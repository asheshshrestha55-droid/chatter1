import {
  generateVAPIDKeys,
  sendNotification,
  setVapidDetails,
} from 'web-push';
import type { MessengerStore, StoredPushSubscription } from './store.ts';

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  source: 'env' | 'ephemeral';
}

let cachedVapid: VapidConfig | null = null;

export function getVapidConfig(): VapidConfig {
  if (cachedVapid) return cachedVapid;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const envSubject =
    process.env.VAPID_SUBJECT?.trim() || 'mailto:support@chatter.app';

  if (envPub && envPriv) {
    setVapidDetails(envSubject, envPub, envPriv);
    cachedVapid = {
      publicKey: envPub,
      privateKey: envPriv,
      subject: envSubject,
      source: 'env',
    };
    return cachedVapid;
  }

  const generated = generateVAPIDKeys();
  setVapidDetails(envSubject, generated.publicKey, generated.privateKey);
  cachedVapid = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubject,
    source: 'ephemeral',
  };
  return cachedVapid;
}

export function isVapidEnvConfigured(): boolean {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

export function validatePushSubscriptionInput(
  raw: unknown
): { valid: true; subscription: Omit<StoredPushSubscription, 'userId' | 'createdAt'> } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Push subscription object is required.' };
  }
  const obj = raw as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };

  if (typeof obj.endpoint !== 'string' || obj.endpoint.length > 1024) {
    return { valid: false, error: 'Invalid push endpoint.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(obj.endpoint);
  } catch {
    return { valid: false, error: 'Malformed push endpoint URL.' };
  }

  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    return { valid: false, error: 'Push endpoint must use HTTPS.' };
  }

  const p256dh = obj.keys?.p256dh;
  const auth = obj.keys?.auth;
  if (
    typeof p256dh !== 'string' ||
    p256dh.length < 16 ||
    p256dh.length > 256 ||
    typeof auth !== 'string' ||
    auth.length < 8 ||
    auth.length > 128
  ) {
    return { valid: false, error: 'Invalid push encryption keys.' };
  }

  return {
    valid: true,
    subscription: {
      endpoint: parsed.toString(),
      p256dh,
      auth,
    },
  };
}

export async function dispatchWebPushNotification(
  store: MessengerStore,
  userId: string,
  payload: {
    title: string;
    body: string;
    tag?: string;
    url?: string;
    ttl?: number;
  }
): Promise<{accepted:number;failed:number}> {
  const subs = store.getPushSubscriptionsForUser(userId);
  let accepted=0;
  const finish=()=>{
    const failed=subs.length-accepted;
    {
      store.recordHealth?.('push_ok',accepted);
      store.recordHealth?.('push_failed',failed);
    }
    return {accepted,failed};
  };
  if (!subs.length) return finish();

  try { getVapidConfig(); } catch { return finish(); }

  const encoded = JSON.stringify({
    title: payload.title.slice(0, 80),
    body: payload.body.slice(0, 180),
    tag: payload.tag || 'chatter-alert',
    url: payload.url || '/',
  });

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          encoded,
          { TTL: payload.ttl ?? 3600, urgency: payload.ttl ? 'high' : 'normal' }
        );
        accepted++;
      } catch (err) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          store.removePushSubscription(sub.endpoint);
        }
      }
    })
  );
  return finish();
}
