import { createSign } from 'node:crypto';
import type { MessengerStore } from './store.ts';

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface OAuthToken {
  access_token: string;
  expires_in: number;
}

let cachedAccessToken: { value: string; expiresAt: number } | null = null;

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function getServiceAccount(): FirebaseServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FirebaseServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
    return null;
  }
}

export function isFirebaseMessagingConfigured(): boolean {
  return getServiceAccount() !== null;
}

async function getAccessToken(account: FirebaseServiceAccount): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: account.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = header + '.' + claims;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = unsigned + '.' + signer.sign(account.private_key).toString('base64url');
  const response = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google OAuth token request failed (${response.status}).`);
  const result = await response.json() as OAuthToken;
  cachedAccessToken = { value: result.access_token, expiresAt: Date.now() + result.expires_in * 1000 };
  return result.access_token;
}

export async function sendFcmToUser(
  store: MessengerStore,
  userId: string,
  payload: {
    title: string;
    body: string;
    data?: Record<string, string>;
    priority?: 'normal' | 'high';
    channelId?: string;
    dataOnly?: boolean;
  }
): Promise<{accepted:number;failed:number}> {
  const account = getServiceAccount();
  const tokens = store.getFcmTokensForUser(userId);
  let accepted=0;
  const finish=()=>{
    const failed=tokens.length-accepted;
    if(payload.data?.type!=='call_closed'){
      store.recordHealth?.('fc_ok',accepted);
      store.recordHealth?.('fc_failed',failed);
    }
    return {accepted,failed};
  };
  if (!account || !tokens.length) return finish();
  try {
    const accessToken = await getAccessToken(account);
    await Promise.allSettled(tokens.map(async ({ token,platform }) => {
      const type=payload.data?.type;
      const isCall=type==='incoming_call'||type==='missed_call'||type==='call_closed';
      if(type==='call_closed'&&platform!=='android-calls')return;
      const dataOnly=isCall?platform==='android-calls':payload.dataOnly;
      const fields={...payload.data};
      if(platform!=='android-calls'){delete fields.key;delete fields.avatar;delete fields.callerName;}
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            data: {
              ...fields,
              ...(dataOnly ? { notificationTitle: payload.title.slice(0, 80), notificationBody: payload.body.slice(0, 180) } : {}),
            },
            ...(dataOnly ? {} : { notification: { title: payload.title.slice(0, 80), body: payload.body.slice(0, 180) } }),
            android: {
              priority: payload.priority ?? 'high',
              ttl: type==='incoming_call'||type==='call_closed' ? '30s' : '3600s',
              ...(dataOnly ? {} : { notification: { channel_id: payload.channelId || 'chatter_messages_custom', sound: payload.channelId === 'chatter_calls' ? 'default' : 'chatter_notification' } }),
            },
          },
        }),
      });
      if (response.ok) { accepted++; return; }
      const detail = await response.text();
      if (detail.includes('UNREGISTERED') || detail.includes('registration-token-not-registered')) {
        store.removeFcmToken(token);
      } else {
        console.warn('FCM send failed:', response.status);
      }
    }));
  } catch (error) {
    console.warn('FCM notification dispatch failed:', error instanceof Error ? error.message : 'Unknown error');
  }
  return finish();
}
