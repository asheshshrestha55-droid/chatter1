import { standings, startOfWeek } from './server/standings.ts';
import { registerInstaller } from './server/androidInstaller.ts';
import {readRules, rollDice, movePiece} from './src/shared/ludoRules.ts';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  checkSlidingWindowLimit,
  EMAIL_PATTERN,
  extractMentions,
  MAX_COMMENT_LENGTH,
  MAX_MESSAGE_LENGTH,
  MIN_PASSWORD_LENGTH,
  toggleReaction,
  toggleStringMembership,
  validateFeedPostPayload,
  validateMessagePayload,
  validateProfileInput,
  validateRegistrationInput,
} from './src/shared/chatLogic.ts';
import type {
  AdminOverview,
  AdminProductionStatus,
  AuditLogEntry,
  ChatThemeColor,
  Conversation,
  FeedComment,
  FeedPost,
  StoryPost,
  FriendRequest,
  Message,
  ModerationReport,
  NotificationItem,
  NotificationType,
  PostAudience,
  LiveRoom,
  LudoRoom,
  ReportReason,
  WsClientEvent,
  WsServerEvent,
} from './src/shared/types.ts';
import {
  extractBearerToken,
  hashSecret,
  sanitizeUser,
  signSessionToken,
  verifySecret,
  verifySessionToken,
  type SessionClaims,
} from './server/auth.ts';
import { sendVerificationOrResetEmail } from './server/mailer.ts';
import { isFirebaseMessagingConfigured, sendFcmToUser } from './server/firebaseMessaging.ts';
import {
  getUploadStorageStats,
  isObjectStorageS3Enabled,
  loadUploadedImage,
  saveUploadedImage,
} from './server/objectStorage.ts';
import {
  dispatchWebPushNotification,
  getVapidConfig,
  isVapidEnvConfigured,
  validatePushSubscriptionInput,
} from './server/push.ts';
import type { StoredUserRecord } from './server/seedData.ts';
import { MessengerStore } from './server/store.ts';
import { getUserConversationData, isConversationParticipant } from './server/security.ts';

const PORT = Number(process.env.PORT ?? 3000);
const VALID_THEME_COLORS = new Set<ChatThemeColor>([
  '#0084FF',
  '#7C3AED',
  '#0D9488',
  '#E11D48',
  '#EA580C',
]);
const VALID_REPORT_REASONS = new Set<ReportReason>([
  'spam',
  'harassment',
  'inappropriate',
  'other',
]);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const capacitorOrigins = new Set(['https://localhost', 'capacitor://localhost']);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && capacitorOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(origin && capacitorOrigins.has(origin) ? 204 : 403);
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }
    next();
  });
  app.use(express.json({ limit: '12mb' }));

  const store = await MessengerStore.create();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url ?? '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  const socketToUser = new Map<WebSocket, string>();
  const liveRooms = new Map<string, { room: LiveRoom; participants: Set<string>; pendingRequests: Set<string> }>();
  // Voice is scoped to one live socket per player and never enters saved game state.
  const speakers = new Map<WebSocket, { roomId: string; userId: string }>();
  const dropVoice = (socket: WebSocket) => {
    const member = speakers.get(socket);
    if (!member) return;
    speakers.delete(socket);
    for (const [other, listener] of speakers) {
      if (listener.roomId === member.roomId && other.readyState === WebSocket.OPEN)
        other.send(JSON.stringify({type:'ludo:voice',payload:{roomId:member.roomId,action:'leave',peer:member.userId}}));
    }
  };
  const ludoRooms = new Map<string, LudoRoom>();
  const savedLudoRooms = await store.loadLudoRooms();
  const knownUserIds = new Set(store.getSnapshot().users.map((user) => user.id));
  const ludoRoomCutoff = Date.now() - 6 * 60 * 60_000;
  for (const room of savedLudoRooms) {
    if (room.updatedAt >= ludoRoomCutoff && room.players.length > 0 &&
        room.players.every((player) => knownUserIds.has(player.userId))) {
      ludoRooms.set(room.id, room);
    } else {
      store.deleteLudoRoom(room.id);
    }
  }
  const getPublicLiveRooms = (): LiveRoom[] => Array.from(liveRooms.values()).map(({ room }) => ({ ...room, viewerIds: [...room.viewerIds] }));
  const rateLimitBuckets = new Map<string, number[]>();
  // Track unanswered calls so the callee receives one missed-call alert.
  // This is intentionally short-lived and is cleared on accept, decline, or hang-up.
  const pendingCalls = new Map<string, {
    declineKey: string;
    timer: ReturnType<typeof setTimeout>;
    callerId: string;
    callerName: string;
    recipientId: string;
    conversationId: string;
    media: 'audio' | 'video';
  }>();
  const sendMissedCallAlert = (callId: string) => {
    const pending = pendingCalls.get(callId);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingCalls.delete(callId);

    const ended = {type:'call:end' as const,payload:{callId,conversationId:pending.conversationId,fromUserId:pending.callerId,media:pending.media}};
    sendToUser(pending.recipientId,ended);
    sendToUser(pending.callerId,{...ended,payload:{...ended.payload,fromUserId:pending.recipientId}});
    // Save the missed call as a conversation message so it appears in chat
    // history on every device, even after the app is closed or refreshed.
    const snapshot = store.getSnapshot();
    const conversation = snapshot.conversations.find((item) => item.id === pending.conversationId);
    if (conversation) {
      const now = Date.now();
      const message: Message = {
        id: `m_${now}_${crypto.randomBytes(3).toString('hex')}`,
        conversationId: pending.conversationId,
        senderId: pending.callerId,
        text: pending.media === 'video' ? 'Missed video call' : 'Missed voice call',
        createdAt: now,
        reactions: [],
        readBy: [pending.callerId],
      };
      snapshot.messages.push(message);
      conversation.updatedAt = now;
      store.persist();
      broadcastToConversation(conversation.id, {
        type: 'message:created',
        payload: { message },
      });
    }

    void dispatchWebPushNotification(store,pending.recipientId,{
      title:'Missed Chatter call',body:pending.callerName+' called you',
      tag:'call:'+callId,url:'/#chat='+encodeURIComponent(pending.conversationId)
    });
    void sendFcmToUser(store, pending.recipientId, {
      title: 'Missed Chatter call',dataOnly:true,
      body: `${pending.callerName} called you`,
      data: {
        type: 'missed_call',
        callId,
        conversationId: pending.conversationId,
        fromUserId: pending.callerId,
      },
      priority: 'high',
      channelId: 'chatter_calls',
    });
  };


  const enforceRateLimit = (
    req: express.Request,
    res: express.Response,
    bucket: string,
    maxAttempts = 15,
    windowMs = 5 * 60_000
  ): boolean => {
    const key = `${bucket}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const existing = rateLimitBuckets.get(key) ?? [];
    const check = checkSlidingWindowLimit(existing, now, windowMs, maxAttempts);
    rateLimitBuckets.set(key, check.recentTimestamps);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        error: `Too many attempts. Please wait ${check.retryAfterSec}s and try again.`,
      });
      return false;
    }
    return true;
  };

  const getOnlineUserIds = (): string[] => {
    const data = store.getSnapshot();
    const visibleOnline = new Set<string>();
    for (const userId of socketToUser.values()) {
      const user = data.users.find((u) => u.id === userId);
      if (user && user.showActiveStatus && !user.isSuspended) {
        visibleOnline.add(userId);
      }
    }
    return Array.from(visibleOnline);
  };

  const broadcast = (event: WsServerEvent, excludeSocket?: WebSocket) => {
    for (const client of wss.clients) {
      const recipientId = socketToUser.get(client);
      if (client === excludeSocket || !recipientId || client.readyState !== WebSocket.OPEN) continue;
      let outgoing = event;
      if (event.type === 'user:updated' && event.payload.user.id !== recipientId) {
        outgoing = {
          ...event,
          payload: {
            user: { ...event.payload.user, email: '', blockedUserIds: [] },
          },
        };
      }
      if ((event.type === 'feed:post:created' || event.type === 'feed:post:updated') &&
          event.payload.post.audience === 'contacts' && event.payload.post.authorId !== recipientId) continue;
      client.send(JSON.stringify(outgoing));
    }
  };

  const broadcastToConversation = (conversationId: string, event: WsServerEvent, excludeSocket?: WebSocket) => {
    const conversation = store.getSnapshot().conversations.find((item) => item.id === conversationId);
    if (!conversation) return;
    for (const [client, recipientId] of socketToUser.entries()) {
      if (client !== excludeSocket && client.readyState === WebSocket.OPEN &&
          isConversationParticipant(conversation, recipientId)) client.send(JSON.stringify(event));
    }
  };

  const sendToUser = (userId: string, event: WsServerEvent): boolean => {
    const encoded = JSON.stringify(event);
    let delivered = false;
    for (const [client, mappedUserId] of socketToUser.entries()) {
      if (mappedUserId === userId && client.readyState === WebSocket.OPEN) {
        client.send(encoded);
        delivered = true;
      }
    }
    return delivered;
  };


  const sendLudoError = (ws: WebSocket, message: string) => {
    ws.send(JSON.stringify({ type: 'ludo:error', payload: { message } } satisfies WsServerEvent));
  };
  const sendLudoRoom = (room: LudoRoom) => {
    store.saveLudoRoom(room);
    const event: WsServerEvent = { type: 'ludo:room', payload: { room } };
    for (const player of room.players) sendToUser(player.userId, event);
  };
  const findLudoRoomForUser = (userId: string) =>
    [...ludoRooms.values()].find((room) => room.players.some((player) => player.userId === userId));
  const ludoColors = ['red', 'green', 'yellow', 'blue'] as const;
  const makeLudoCode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i += 1) code += alphabet[crypto.randomInt(alphabet.length)];
    return code;
  };

  const broadcastLiveRooms = () => broadcast({ type: 'live:list', payload: { rooms: getPublicLiveRooms() } });

  const broadcastPresence = () => {
    broadcast({
      type: 'presence:update',
      payload: { onlineUserIds: getOnlineUserIds() },
    });
  };

  const SESSION_COOKIE_NAME = 'chatter_session';
  const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
  const readSessionCookie = (req: express.Request): string | null => {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;
    const entry = cookieHeader.split(';').map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
    if (!entry) return null;
    try {
      return decodeURIComponent(entry.slice(SESSION_COOKIE_NAME.length + 1));
    } catch {
      return null;
    }
  };
  // Renew the remembered device on launch, separately from short-lived API access.
  const deviceLifetime = 180 * 86400;
  const deviceKey = (req: express.Request) =>
    req.headers.cookie?.match(/(?:^|;\s*)chatter_device=([a-f0-9]{64})(?:;|$)/)?.[1];
  const digestDevice = (key: string) => crypto.createHash('sha256').update(key).digest('hex');
  const writeDevice = (req: express.Request, res: express.Response, key?: string) => {
    const native = capacitorOrigins.has(req.headers.origin ?? '');
    res.cookie('chatter_device', key ?? '', {
      path: '/api/auth', httpOnly: true, sameSite: native ? 'none' : 'lax',
      secure: native || req.secure || req.headers['x-forwarded-proto'] === 'https',
      maxAge: key ? deviceLifetime * 1000 : 0,
    });
  };
  const setSessionCookie = (
    req: express.Request,
    res: express.Response,
    token: string,
    rememberMe = false
  ) => {
    const isCapacitorOrigin = capacitorOrigins.has(req.headers.origin ?? '');
    const secure = isCapacitorOrigin || req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    const sameSite = isCapacitorOrigin ? 'None' : 'Lax';
    const maxAge = rememberMe ? `; Max-Age=${SESSION_COOKIE_MAX_AGE_SECONDS}` : '';
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=${sameSite}; Path=/${maxAge}${secure}`
    );
  };
  const clearSessionCookie = (req: express.Request, res: express.Response) => {
    const isCapacitorOrigin = capacitorOrigins.has(req.headers.origin ?? '');
    const secure = isCapacitorOrigin || req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    const sameSite = isCapacitorOrigin ? 'None' : 'Lax';
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=0${secure}`
    );
  };

  const authenticateRequest = (req: express.Request, allowUnverified = false): SessionClaims | null => {
    const token = extractBearerToken(req.headers.authorization) ?? readSessionCookie(req);
    if (!token) return null;
    const claims = verifySessionToken(token);
    if (!claims) return null;
    const user = store.getSnapshot().users.find((u) => u.id === claims.userId);
    if (
      !user ||
      user.isSuspended ||
      (!allowUnverified && !user.emailVerified) ||
      user.tokenVersion !== claims.tokenVersion ||
      (claims.admin && user.appRole !== 'admin')
    ) {
      return null;
    }
    return claims;
  };

  const areContacts = (firstId: string, secondId: string): boolean =>
    store.getSnapshot().friendRequests.some((item) => item.status === 'accepted' && ((item.senderId === firstId && item.recipientId === secondId) || (item.senderId === secondId && item.recipientId === firstId)));

  const isAdminPasscodeConfigured = (): boolean => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode && envPasscode.length > 0) return true;
    return Boolean(store.getSnapshot().adminPasscodeHash);
  };

  const recordAuditLog = (
    actorId: string,
    action: string,
    targetLabel: string,
    details: string
  ) => {
    const data = store.getSnapshot();
    const entry: AuditLogEntry = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      actorId,
      action,
      targetLabel,
      details,
      createdAt: Date.now(),
    };
    data.auditLogs.unshift(entry);
    if (data.auditLogs.length > 500) {
      data.auditLogs.length = 500;
    }
  };

  const emitNotification = (params: {
    recipientId: string;
    actorId: string;
    type: NotificationType;
    targetType: 'conversation' | 'post' | 'story' | 'admin';
    targetId: string;
    previewText: string;
  }) => {
    if (params.recipientId === params.actorId) return;
    const data = store.getSnapshot();
    const recipient = data.users.find((u) => u.id === params.recipientId);
    if (!recipient || recipient.isSuspended) return;
    if ((recipient.blockedUserIds ?? []).includes(params.actorId)) return;

    const notification: NotificationItem = {
      id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: params.type,
      targetType: params.targetType,
      targetId: params.targetId,
      previewText: params.previewText.slice(0, 140),
      createdAt: Date.now(),
      read: false,
    };
    data.notifications.unshift(notification);
    if (data.notifications.length > 400) {
      data.notifications.length = 400;
    }
    sendToUser(params.recipientId, {
      type: 'notification:created',
      payload: { notification },
    });
    void dispatchWebPushNotification(store, params.recipientId, {
      title: 'Chatter',
      body: notification.previewText,
      tag: `${params.targetType}:${params.targetId}`,
      url: params.targetType==='conversation' ? '/#chat='+encodeURIComponent(params.targetId) : '/#alerts',
    });
    void sendFcmToUser(store, params.recipientId, {
      title: data.users.find((user) => user.id === params.actorId)?.name || 'Chatter',
      body: notification.previewText,
      data: { type: 'message', targetType: params.targetType, targetId: params.targetId },
      priority: 'high',
      channelId: 'chatter_messages_custom',
      dataOnly: params.targetType === 'conversation',
    });
  };

  const notifyMentionedUsers = (params: {
    text: string;
    actorId: string;
    targetType: 'conversation' | 'post';
    targetId: string;
    previewText: string;
    allowedUserIds?: Set<string>;
  }): Set<string> => {
    const data = store.getSnapshot();
    const usernames = extractMentions(params.text);
    const notifiedIds = new Set<string>();
    for (const handle of usernames) {
      const targetUser = data.users.find(
        (u) => u.username.toLowerCase() === handle
      );
      if (!targetUser || targetUser.id === params.actorId) continue;
      if (params.allowedUserIds && !params.allowedUserIds.has(targetUser.id)) {
        continue;
      }
      notifiedIds.add(targetUser.id);
      emitNotification({
        recipientId: targetUser.id,
        actorId: params.actorId,
        type: 'mention',
        targetType: params.targetType,
        targetId: params.targetId,
        previewText: params.previewText,
      });
    }
    return notifiedIds;
  };

  // Metered TURN credentials are created server-side and rotated before expiry.
  // The account Secret Key never leaves this process.
  const meteredDomain = (process.env.METERED_DOMAIN ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const meteredSecretKey = process.env.METERED_SECRET_KEY?.trim() ?? '';
  // Optional pre-created TURN credential. This is distinct from the account secret.
  const provisionedTurnKey = process.env.METERED_TURN_API_KEY?.trim() ?? '';
  // A dedicated relay login from Metered's RTCConfiguration can be used
  // without the account API. Only the authenticated ICE endpoint serves it.
  const relayUser = process.env.METERED_TURN_USERNAME?.trim();
  const relayPassword = process.env.METERED_TURN_PASSWORD?.trim();
  const directRelay = relayUser && relayPassword && relayPassword !== '<PASSWORD>' ? [
    {urls:'stun:stun.relay.metered.ca:80'},
    ...['turn:global.relay.metered.ca:80',
        'turn:global.relay.metered.ca:80?transport=tcp',
        'turn:global.relay.metered.ca:443',
        'turns:global.relay.metered.ca:443?transport=tcp'
    ].map(urls => ({urls,username:relayUser,credential:relayPassword})),
  ] : null;
  if (directRelay) console.info('Chatter direct TURN configuration loaded.');
  const meteredConfigured = /^[a-z0-9.-]+\.metered\.live$/i.test(meteredDomain) && Boolean(meteredSecretKey || provisionedTurnKey);
  const turnCredentialLifetimeMs = 48 * 60 * 60_000;
  let turnIceServers: unknown[] | null = null;
  let turnIceServersExpiresAt = 0;
  let pendingTurnApiKey: string | null = null;
  let pendingTurnCreatedAt = 0;
  let pendingTurnExpiresAt = 0;
  let turnRefreshPromise: Promise<void> | null = null;

  const refreshTurnIceServers = async (): Promise<void> => {
    if (!meteredConfigured) return;
    if (turnRefreshPromise) return turnRefreshPromise;
    turnRefreshPromise = (async () => {
      if (provisionedTurnKey) {
        pendingTurnApiKey = provisionedTurnKey;
        pendingTurnCreatedAt = 0;
        pendingTurnExpiresAt = Date.now() + 30*60_000;
      }
      if (pendingTurnApiKey && Date.now() >= pendingTurnExpiresAt - 5 * 60_000) {
        pendingTurnApiKey = null;
      }
      if (!pendingTurnApiKey) {
        const createUrl = new URL(`https://${meteredDomain}/api/v1/turn/credential`);
        createUrl.searchParams.set('secretKey', meteredSecretKey);
        const createResponse = await fetch(createUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiryInSeconds: 172800, label: 'chatter-server-managed' }),
        });
        if (!createResponse.ok) {
          throw new Error(`Metered credential creation failed (HTTP ${createResponse.status}).`);
        }
        const created = await createResponse.json() as { apiKey?: unknown };
        if (typeof created.apiKey !== 'string' || !created.apiKey) {
          throw new Error('Metered did not return a TURN credential API key.');
        }
        pendingTurnApiKey = created.apiKey;
        pendingTurnCreatedAt = Date.now();
        pendingTurnExpiresAt = pendingTurnCreatedAt + turnCredentialLifetimeMs;
      }

      // Metered documents up to two minutes for new credentials to propagate.
      const propagationWait = 120_000 - (Date.now() - pendingTurnCreatedAt);
      if (propagationWait > 0) {
        await new Promise((resolve) => setTimeout(resolve, propagationWait));
      }

      const credentialsUrl = new URL(`https://${meteredDomain}/api/v1/turn/credentials`);
      credentialsUrl.searchParams.set('apiKey', pendingTurnApiKey);
      const credentialsResponse = await fetch(credentialsUrl,{signal:AbortSignal.timeout(10000)});
      if (!credentialsResponse.ok) {
        throw new Error(`Metered ICE server lookup failed (HTTP ${credentialsResponse.status}).`);
      }
      const iceServers = await credentialsResponse.json() as unknown;
      if (!Array.isArray(iceServers) || iceServers.length === 0 ||
          !iceServers.every((item) => item && typeof item === 'object' && 'urls' in item)) {
        throw new Error('Metered returned an invalid ICE server list.');
      }
      if (!iceServers.some(item => item.username && item.credential &&
        [item.urls].flat().some(url => typeof url === 'string' && /^turns?:/i.test(url)))) {
        throw new Error('Metered returned no usable relay.');
      }
      console.info('Chatter TURN relay configuration loaded.');
      turnIceServers = iceServers;
      turnIceServersExpiresAt = pendingTurnExpiresAt;
      pendingTurnApiKey = null;
      pendingTurnCreatedAt = 0;
      pendingTurnExpiresAt = 0;
    })().finally(() => {
      turnRefreshPromise = null;
    });
    return turnRefreshPromise;
  };

  // One active solo run per account and game. Never accept client-supplied points.
  const runs = new Map<string,{id:string; started:number}>();
  app.post('/api/games/run', async (req,res) => {
    const claims = authenticateRequest(req);
    if (!claims) return res.sendStatus(401);
    const {game,action,id,score} = req.body ?? {};
    if (game !== 'ludo' && game !== 'lake' && game !== 'rush') return res.sendStatus(400);
    const key = claims.userId+':'+game;
    const now = Date.now();
    if (action === 'start') {
      const run = {id:crypto.randomUUID(),started:now};
      runs.set(key,run);
      return res.json({id:run.id});
    }
    const run = runs.get(key);
    if (action !== 'finish' || !run || run.id !== id) return res.sendStatus(409);
    runs.delete(key);
    const elapsed = (now-run.started)/1000;
    // Allow the previous client envelope plus the faster long-run distance.
    // Integrate both phases, with two seconds of clock tolerance and maximum boost.
    const seconds=elapsed+2;
    const early=Math.min(seconds,15/.52), late=seconds-early;
    const rushMax=Math.max(33*seconds,1.32*(10*early+.26*early**2+25*late+.13*late**2));
    if (!Number.isSafeInteger(score) || score < 1 || elapsed > 21600 ||
        (game === 'lake' && (score < 6 || score > 56 || elapsed < 3)) ||
        (game === 'rush' && score > rushMax) ||
        (game === 'ludo' && (score !== 1 || elapsed < 5))) return res.sendStatus(400);
    try {
      await store.recordGame(game,claims.userId,score,run.id);
      return res.sendStatus(204);
    } catch {return res.sendStatus(503);}
  });
  const slotsDigest=(value:string)=>crypto.createHash('sha256').update(value).digest('hex');
  const slotsCookie={path:'/api/slots-admin',secure:true,httpOnly:true,sameSite:'strict' as const};
  app.use('/api/slots-admin',async(req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST'||req.get('X-Slots-Admin')!=='1')return res.sendStatus(403);
    const secret=req.headers.cookie?.match(/(?:^|;\s*)__Secure-chatter_slots=([a-f0-9]{64})(?:;|$)/)?.[1];
    const digest=slotsDigest(secret??'');
    try{
      if(req.path==='/logout'){
        await store.endSlotsSession(digest);
        res.clearCookie('__Secure-chatter_slots',slotsCookie);
        return res.sendStatus(204);
      }
      if(req.path==='/login'||req.path==='/setup'){
        if(!enforceRateLimit(req,res,'slots:login',8,300000))return;
        const {email,password,key}=req.body??{};
        if(typeof email!=='string'||email.length>254||!EMAIL_PATTERN.test(email.trim())||typeof password!=='string'||password.length<12||password.length>128)return res.sendStatus(400);
        const normalized=email.trim().toLowerCase();
        if(req.path==='/setup'){
          if(typeof key!=='string'||key.length>100||slotsDigest(key.trim())!=='683cf77f70076393fe8e5b8acee4dc49f1a08508e9680b9ba7481aeaaf934fae')return res.sendStatus(403);
          if(!await store.createSlotsAccount(normalized,hashSecret(password)))return res.sendStatus(409);
        }else{
          const account=await store.slotsAccount();
          if(!account||!verifySecret(password,account.password_hash)||account.email!==normalized)return res.sendStatus(401);
        }
        const session=crypto.randomBytes(32).toString('hex');
        await store.startSlotsSession(slotsDigest(session));
        res.cookie('__Secure-chatter_slots',session,{...slotsCookie,maxAge:28800000});
        return res.sendStatus(204);
      }
      const active=!!secret&&await store.slotsSession(digest);
      if(req.path==='/status')return res.json({active,configured:!!await store.slotsAccount()});
      if(!active)return res.sendStatus(403);
      if(req.path==='/players')return res.json(store.getSnapshot().users.map(({id,name,username})=>({id,name,username})));
      next();
    }catch{return res.sendStatus(503);}
  });

  app.post('/api/slots-admin/reset/:id',async(req,res)=>{
    if(!enforceRateLimit(req,res,'slots:reset',4,300000))return;
    const user=store.getSnapshot().users.find(u=>u.id===req.params.id);
    if(!user||user.appRole==='admin'||!user.emailVerified)return res.sendStatus(400);
    const code=String(crypto.randomInt(100000,1000000));
    user.resetCodeHash=hashSecret(code);
    user.resetCodeExpiresAt=Date.now()+900000;
    store.persist();
    try{
      const delivery=await sendVerificationOrResetEmail({to:user.email,subject:'Your Chatter password reset code',purpose:'reset',code,recipientName:user.name});
      if(!delivery.delivered)return res.sendStatus(503);
      recordAuditLog('slots-admin','user:reset_code_issued',user.username,'Reset email requested by Slots Admin');
      store.persist();
      return res.sendStatus(204);
    }catch{return res.sendStatus(503);}
  });

  app.post('/api/slots-admin/wallet/:id',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');

    const target=store.getSnapshot().users.find(u=>u.id===req.params.id);
    if(!target)return res.sendStatus(404);
    const {action,amount,note,revision,before=Number.MAX_SAFE_INTEGER,spins=false}=req.body??{};
    if(!['read','credit','redeem'].includes(action)||!Number.isSafeInteger(before)||before<1||typeof spins!=='boolean')return res.sendStatus(400);
    if(action!=='read'){
      if(!enforceRateLimit(req,res,'admin:slots',30,60000))return;
      if(!Number.isSafeInteger(amount)||amount<1||!Number.isSafeInteger(revision)||revision<0||
        typeof note!=='string'||!note.trim()||note.length>160)return res.sendStatus(400);
    }
    try{
      const board=standings(await store.gameStandings(),startOfWeek(new Date()),target.id,new Map(),Infinity);
      if(action!=='read'){
        const ok=await store.adjustSlots(target.id,board.earned,revision,action==='credit'?amount:-amount,'slots-admin',note.trim());
        return res.sendStatus(ok?204:409);
      }
      const wallet=await store.spinWallet(target.id,board.earned);
      return res.json({...wallet,earned:board.earned,awards:board.history,...await store.slotRecords(target.id,before,spins)});
    }catch{return res.sendStatus(503);}
  });

  app.post('/api/games/slots',async(req,res)=>{
    const claims=authenticateRequest(req);
    if(!claims)return res.sendStatus(401);
    if(!enforceRateLimit(req,res,'games:slots',100,60000))return;
    const {id,bet,revision}=req.body??{};
    if(id!==undefined&&(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||![1,2,5,10,25].includes(bet)||!Number.isSafeInteger(revision)||revision<0))return res.sendStatus(400);
    try{
      const rows=await store.gameStandings();
      const {earned}=standings(rows,startOfWeek(new Date()),claims.userId,new Map());
      res.setHeader('Cache-Control','no-store');
      if(id===undefined)return res.json(await store.spinWallet(claims.userId,earned));
      const grid=Array.from({length:3},()=>Array.from({length:3},()=>crypto.randomInt(6)));
      let win=0;
      for(const [a,b,c] of [[0,0,0],[1,1,1],[2,2,2],[0,1,2],[2,1,0]]){
        const symbol=grid[0][a];
        if(grid[1][b]===symbol&&grid[2][c]===symbol)win+=bet*[2,3,5,7,10,14][symbol];
      }
      return res.json(await store.spinWallet(claims.userId,earned,{id,revision,bet,grid,win}));
    }catch{return res.sendStatus(503);}
  });

  app.get('/api/games/standings',async(req,res)=>{
    const claims=authenticateRequest(req);
    if(!claims) return res.sendStatus(401);
    try {
      const rows=await store.gameStandings();
      const players=new Map(store.getSnapshot().users.filter(u=>!u.isSuspended).map(u=>[u.id,u.name] as const));
      res.setHeader('Cache-Control','no-store');
      const board=standings(rows,startOfWeek(new Date()),claims.userId,players);
      const {balance}=await store.spinWallet(claims.userId,board.earned);
      return res.json({...board,balance});
    } catch { return res.sendStatus(503); }
  });

  app.get('/api/turn/ice-servers', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (directRelay) {
      res.setHeader('Cache-Control','private, no-store');
      res.json({iceServers:directRelay});
      return;
    }
    if (!meteredConfigured) {
      res.status(503).json({ error: 'TURN service is not configured.' });
      return;
    }
    if (!turnIceServers || turnIceServersExpiresAt - Date.now() < (provisionedTurnKey ? 60_000 : 60 * 60_000)) {
      res.setHeader('Retry-After', '60');
      res.status(503).json({ error: 'Call relay unavailable. Direct calls may still work.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ iceServers: turnIceServers });
  });

  // Health & readiness probes for Cloud Run / container orchestrators
  registerInstaller(app);
  app.get(['/api/health', '/api/ready'], (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSec: Math.round(process.uptime()),
      storage: 'neon-postgres',
      objectStorage: isObjectStorageS3Enabled() ? 's3' : 'local',
      emailProvider: process.env.RESEND_API_KEY?.trim() ? 'resend' : 'preview',
      vapidConfigured: isVapidEnvConfigured(),
      firebaseMessagingConfigured: isFirebaseMessagingConfigured(),
      activeSockets: wss.clients.size,
    });
  });

  // Web Push VAPID public key & subscription lifecycle
  app.get('/api/push/vapid-public-key', (_req, res) => {
    const vapid = getVapidConfig();
    res.json({
      publicKey: vapid.publicKey,
      configuredFromEnv: vapid.source === 'env',
    });
  });

  function dismissRing(userId:string,callId:string){
    void sendFcmToUser(store,userId,{title:'Call ended',body:'',priority:'high',dataOnly:true,
      data:{type:'call_closed',callId}});
  }
  app.post('/api/call/decline',(req,res)=>{
    const {callId,key}=req.body??{};
    const call=typeof callId==='string'?pendingCalls.get(callId):undefined;
    if(!call||typeof key!=='string'||key!==call.declineKey){res.sendStatus(404);return;}
    pendingCalls.delete(callId);
    clearTimeout(call.timer);
    const payload={callId,conversationId:call.conversationId,media:call.media};
    sendToUser(call.callerId,{type:'call:decline',payload:{...payload,fromUserId:call.recipientId}});
    sendToUser(call.recipientId,{type:'call:end',payload:{...payload,fromUserId:call.callerId}});
    dismissRing(call.recipientId,callId);
    res.sendStatus(204);
  });

  app.post('/api/diagnostics',(req,res)=>{
    if(!authenticateRequest(req)){res.sendStatus(401);return;}
    if(!enforceRateLimit(req,res,'health',60,60000))return;
    const metric=req.body?.metric;
    if(!['runtime','rejection','connected','recovered','failed','media'].includes(metric)){res.sendStatus(400);return;}
    store.recordHealth(metric);
    res.sendStatus(204);
  });

  app.post('/api/push/test',async(req,res)=>{
    const claims=authenticateRequest(req);
    if(!claims){res.sendStatus(401);return;}
    if(!enforceRateLimit(req,res,'push-test',3,60000))return;
    const alert={title:'Chatter test',body:'Your test notification arrived.'};
    const [web,mobile]=await Promise.all([
      dispatchWebPushNotification(store,claims.userId,alert),
      sendFcmToUser(store,claims.userId,alert)
    ]);
    res.json({accepted:web.accepted+mobile.accepted,failed:web.failed+mobile.failed});
  });

  app.post('/api/push/subscribe', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const check = validatePushSubscriptionInput(req.body);
    if (check.valid === false) {
      res.status(400).json({ error: check.error });
      return;
    }
    store.upsertPushSubscription({
      ...check.subscription,
      userId: claims.userId,
      createdAt: Date.now(),
    });
    res.status(201).json({ subscribed: true });
  });

  app.delete('/api/push/subscribe', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { endpoint?: unknown };
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : '';
    if (!endpoint) {
      res.status(400).json({ error: 'Endpoint is required.' });
      return;
    }
    store.removePushSubscription(endpoint, claims.userId);
    res.json({ unsubscribed: true });
  });

  // Register Android FCM tokens against the authenticated account only.
  app.post('/api/push/fcm-token', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { token?: unknown; callButtons?:boolean; platform?: unknown };
    if (typeof body?.token !== 'string' || body.token.length < 20 || body.token.length > 4096 ||
        (body.platform !== undefined && body.platform !== 'android')) {
      res.status(400).json({ error: 'A valid Android FCM token is required.' });
      return;
    }
    const now = Date.now();
    store.upsertFcmToken({
      token: body.token,
      userId: claims.userId,
      platform: body.callButtons===true?'android-calls':'android',
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ registered: true });
  });

  app.delete('/api/push/fcm-token', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { token?: unknown };
    if (typeof body?.token !== 'string' || body.token.length < 20 || body.token.length > 4096) {
      res.status(400).json({ error: 'A valid FCM token is required.' });
      return;
    }
    store.removeFcmToken(body.token, claims.userId);
    res.json({ removed: true });
  });

  // Serve uploaded images safely (local disk or S3-compatible proxy) with immutable caching
  app.get('/api/uploads/:filename', async (req, res) => {
    const loaded = await loadUploadedImage(req.params.filename);
    if (!loaded) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', loaded.contentType);
    if (loaded.kind === 'file') {
      res.sendFile(loaded.filePath);
      return;
    }
    res.send(loaded.buffer);
  });

  // Upload image as base64 dataUrl (persists to S3/R2 when configured, or local disk fallback)
  app.post('/api/uploads', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { dataUrl?: unknown };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ error: 'Image dataUrl is required.' });
      return;
    }
    const match = body.dataUrl.match(
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) {
      res
        .status(400)
        .json({ error: 'Only PNG, JPEG, WEBP, or GIF images are supported.' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Image exceeds the 8MB size limit.' });
      return;
    }
    try {
      const saved = await saveUploadedImage({ buffer, ext });
      res.status(201).json({ url: saved.url, driver: saved.driver });
    } catch {
      res.status(500).json({ error: 'Unable to store uploaded image.' });
    }
  });


  // Upload authenticated voice messages to the configured persistent object storage.
  app.post('/api/uploads/audio', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { dataUrl?: unknown };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ error: 'Voice recording is required.' });
      return;
    }
    const match = body.dataUrl.match(/^data:audio\/(webm|ogg|mp4|mpeg);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Unsupported voice recording format.' });
      return;
    }
    const ext = match[1] === 'mpeg' ? 'mp3' : match[1] === 'mp4' ? 'm4a' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength < 1 || buffer.byteLength > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Voice recording must be smaller than 8MB.' });
      return;
    }
    try {
      const saved = await saveUploadedImage({ buffer, ext });
      res.status(201).json({ url: saved.url, driver: saved.driver });
    } catch {
      res.status(500).json({ error: 'Unable to store voice recording.' });
    }
  });

  // Bootstrap is private and scoped to the authenticated user's conversations.
  app.get('/api/bootstrap', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const visible = getUserConversationData(data.conversations, data.messages, claims.userId);
    visible.conversations = visible.conversations.filter((conversation) => conversation.participantIds.filter((id) => id !== claims.userId).every((id) => areContacts(claims.userId, id)));
    const visibleIds = new Set(visible.conversations.map((conversation) => conversation.id));
    visible.messages = visible.messages.filter((message) => visibleIds.has(message.conversationId));
    res.json({
      users: data.users.map((record) => {
        const user = sanitizeUser(record);
        if (record.id !== claims.userId) {
          user.email = '';
          user.blockedUserIds = [];
        }
        return user;
      }),
      conversations: visible.conversations,
      messages: visible.messages,
      feedPosts: data.feedPosts.filter((post) => post.audience !== 'contacts' || post.authorId === claims.userId),
      stories: (data.stories ?? []).filter((story) => story.expiresAt > Date.now() && canViewStory(story, claims.userId)),
      onlineUserIds: getOnlineUserIds(),
      friendRequests: data.friendRequests.filter((request) => request.senderId === claims.userId || request.recipientId === claims.userId),
    });
  });

  // --- Authentication, Email Verification, Rate Limiting & Session Revocation ---

  app.get('/api/auth/session', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const key = deviceKey(req);
    if (key) {
      try {
        const user = await store.restoreDevice(digestDevice(key), deviceLifetime);
        if (user) {
          const token = signSessionToken({ userId: user.id, tokenVersion: user.tokenVersion });
          setSessionCookie(req, res, token, true);
          writeDevice(req, res, key);
          res.json({ token, user: sanitizeUser(user) });
          return;
        }
      } catch {
        res.status(503).json({ error: 'Please retry your saved sign-in.' });
        return;
      }
    }
    const token = readSessionCookie(req);
    const claims = authenticateRequest(req);
    if (!token || !claims) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'No active session.' });
      return;
    }
    const user = store.getSnapshot().users.find((candidate) => candidate.id === claims.userId);
    if (!user) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session account not found.' });
      return;
    }
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', async (req, res) => {
    clearSessionCookie(req, res);
    const key = deviceKey(req);
    if (key) {
      writeDevice(req, res);
      await store.forgetDevice(digestDevice(key)).catch(() => console.warn('Device cleanup failed'));
    }
    res.json({ loggedOut: true });
  });

  app.post('/api/auth/register', async (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:register', 10, 5 * 60_000)) return;
    const body = req.body as {
      name?: unknown;
      username?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
      location?: unknown;
      avatarUrl?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const username =
      typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = typeof body.role === 'string' ? body.role.trim().slice(0, 50) : '';
    const location =
      typeof body.location === 'string' ? body.location.trim().slice(0, 60) : '';
    const avatarUrl =
      typeof body.avatarUrl === 'string' ? body.avatarUrl.trim() : '';

    const validation = validateRegistrationInput({
      name,
      username,
      email,
      password,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const data = store.getSnapshot();
    if (data.users.some((u) => u.username.toLowerCase() === username)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    if (data.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with that email already exists.' });
      return;
    }

    const verifyCode = String(crypto.randomInt(100000, 999999));
    const accentPalette = ['#0084FF', '#7C3AED', '#0D9488', '#E11D48', '#EA580C'];
    const newUser: StoredUserRecord = {
      id: `u_${crypto.randomBytes(4).toString('hex')}`,
      name,
      username,
      email,
      emailVerified: false,
      tokenVersion: 1,
      blockedUserIds: [],
      bio: '',
      statusText: 'New on Chatter',
      role: role || 'Member',
      appRole: 'member',
      isSuspended: false,
      location: location || 'Remote',
      avatarUrl,
      accentColor: accentPalette[data.users.length % accentPalette.length],
      showActiveStatus: true,
      lastSeenAt: Date.now(),
      passwordHash: hashSecret(password),
      verifyCodeHash: hashSecret(verifyCode),
      verifyCodeExpiresAt: Date.now() + 15 * 60_000,
    };

    data.users.push(newUser);
    store.persist();

    const delivery = await sendVerificationOrResetEmail({
      to: newUser.email,
      subject: 'Verify your Chatter email address',
      purpose: 'verify',
      code: verifyCode,
      recipientName: newUser.name,
    });

    const sanitized = sanitizeUser(newUser);
    const token = signSessionToken({
      userId: newUser.id,
      tokenVersion: newUser.tokenVersion,
    });
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    res.status(201).json({
      token,
      user: sanitized,
      verificationEmailSent: delivery.delivered,
      verificationPreviewCode: delivery.previewCode,
      message: delivery.delivered
        ? `Verification code sent to ${newUser.email}.`
        : 'Your account is pending email verification, but the email could not be sent. Use Resend code to try again.',
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:login', 12, 5 * 60_000)) return;
    const body = req.body as { identifier?: unknown; password?: unknown; rememberMe?: unknown };
    const identifier =
      typeof body.identifier === 'string'
        ? body.identifier.trim().toLowerCase()
        : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email/username and password are required.' });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        u.username.toLowerCase() === identifier
    );

    if (!user || !user.passwordHash || !verifySecret(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Please try again.' });
      return;
    }
    if (!user.emailVerified) {
      const verificationToken = signSessionToken({
        userId: user.id,
        tokenVersion: user.tokenVersion,
      });
      res.status(403).json({
        error: 'Please verify your email before signing in.',
        verificationRequired: true,
        verificationToken,
        email: user.email,
      });
      return;
    }
    if (user.isSuspended) {
      res
        .status(403)
        .json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    user.lastSeenAt = Date.now();
    store.persist();
    const token = signSessionToken({
      userId: user.id,
      tokenVersion: user.tokenVersion,
    });
    const old = deviceKey(req);
    const key = body.rememberMe === true ? crypto.randomBytes(32).toString('hex') : undefined;
    try {
      if (old) await store.forgetDevice(digestDevice(old));
      if (key) await store.rememberDevice(digestDevice(key), user, deviceLifetime);
    } catch {
      res.status(503).json({ error: 'Could not save your sign-in. Please retry.' });
      return;
    }
    setSessionCookie(req, res, token, !!key);
    writeDevice(req, res, key);
    res.json({ token, user: sanitizeUser(user) });
  });

  // Email verification request & confirm
  app.post('/api/auth/verify-request', async (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:verify-req', 8, 5 * 60_000)) return;
    const claims = authenticateRequest(req, true);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const user = data.users.find((u) => u.id === claims.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.emailVerified) {
      res.json({ message: 'Email is already verified.', alreadyVerified: true });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    user.verifyCodeHash = hashSecret(code);
    user.verifyCodeExpiresAt = Date.now() + 15 * 60_000;
    store.persist();

    const delivery = await sendVerificationOrResetEmail({
      to: user.email,
      subject: 'Verify your Chatter email address',
      purpose: 'verify',
      code,
      recipientName: user.name,
    });

    res.json({
      message: delivery.delivered
        ? `Verification code sent to ${user.email}.`
        : 'Email delivery failed. Please check the email service configuration and try again.',
      emailSent: delivery.delivered,
      previewCode: delivery.previewCode,
    });
  });

  app.post('/api/auth/verify-confirm', (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:verify-confirm', 10, 5 * 60_000)) return;
    const claims = authenticateRequest(req, true);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { code?: unknown };
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the 6-digit verification code.' });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find((u) => u.id === claims.userId);
    if (
      !user ||
      !user.verifyCodeHash ||
      !user.verifyCodeExpiresAt ||
      Date.now() > user.verifyCodeExpiresAt ||
      !verifySecret(code, user.verifyCodeHash)
    ) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    user.emailVerified = true;
    user.verifyCodeHash = undefined;
    user.verifyCodeExpiresAt = undefined;
    store.persist();

    const sanitized = sanitizeUser(user);
    const sessionToken = extractBearerToken(req.headers.authorization);
    if (sessionToken) setSessionCookie(req, res, sessionToken);
    writeDevice(req, res);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    res.json({ user: sanitized });
  });

  app.post('/api/auth/reset-request', async (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:reset-req', 8, 5 * 60_000)) return;
    const body = req.body as { email?: unknown };
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Please enter a valid account email.' });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      res.status(404).json({ error: 'No account found with that email address.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    user.resetCodeHash = hashSecret(code);
    user.resetCodeExpiresAt = Date.now() + 15 * 60_000;
    store.persist();

    const delivery = await sendVerificationOrResetEmail({
      to: user.email,
      subject: 'Your Chatter password reset code',
      purpose: 'reset',
      code,
      recipientName: user.name,
    });

    res.json({
      message: delivery.delivered
        ? `Password reset code sent to ${user.email}.`
        : 'A 6-digit reset code has been generated (expires in 15 minutes).',
      previewCode: delivery.previewCode,
    });
  });

  app.post('/api/auth/reset-confirm', (req, res) => {
    if (!enforceRateLimit(req, res, 'auth:reset-confirm', 10, 5 * 60_000)) return;
    const body = req.body as {
      email?: unknown;
      code?: unknown;
      newPassword?: unknown;
    };
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the 6-digit verification code.' });
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find((u) => u.email.toLowerCase() === email);
    if (
      !user ||
      !user.resetCodeHash ||
      !user.resetCodeExpiresAt ||
      Date.now() > user.resetCodeExpiresAt ||
      !verifySecret(code, user.resetCodeHash)
    ) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    if (!user.emailVerified) {
      res.status(403).json({ error: 'Please verify your email before resetting your password and signing in.' });
      return;
    }

    user.passwordHash = hashSecret(newPassword);
    user.resetCodeHash = undefined;
    user.resetCodeExpiresAt = undefined;
    user.tokenVersion += 1;
    user.lastSeenAt = Date.now();
    store.persist();

    const sanitized = sanitizeUser(user);
    const token = signSessionToken({
      userId: user.id,
      tokenVersion: user.tokenVersion,
    });
    setSessionCookie(req, res, token);
    writeDevice(req, res);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    res.json({ token, user: sanitized });
  });

  app.post('/api/auth/change-password', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find((u) => u.id === claims.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (user.passwordHash) {
      if (!currentPassword || !verifySecret(currentPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    user.passwordHash = hashSecret(newPassword);
    user.tokenVersion += 1;
    store.persist();

    const sanitized = sanitizeUser(user);
    const token = signSessionToken({
      userId: user.id,
      tokenVersion: user.tokenVersion,
      admin: claims.admin,
    });
    setSessionCookie(req, res, token);
    writeDevice(req, res);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    res.json({ token, user: sanitized });
  });

  // Revoke all other sessions for the authenticated user
  app.post('/api/auth/logout-all', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const user = data.users.find((u) => u.id === claims.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    user.tokenVersion += 1;
    store.persist();

    // Disconnect other active sockets belonging to this user
    for (const [client, uid] of socketToUser.entries()) {
      if (uid === user.id) {
        client.close(4001, 'Session rotated');
        socketToUser.delete(client);
      }
    }

    const token = signSessionToken({
      userId: user.id,
      tokenVersion: user.tokenVersion,
    });
    setSessionCookie(req, res, token);
    writeDevice(req, res);
    res.json({
      token,
      user: sanitizeUser(user),
      message: 'Signed out all other sessions and rotated active token.',
    });
  });

  app.get('/api/profile-photos/:id', async (req, res) => {
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(req.params.id)) return res.sendStatus(404);
    try {
      const jpeg = await store.readPhoto(req.params.id);
      if (!jpeg) return res.sendStatus(404);
      res.set('X-Content-Type-Options', 'nosniff').type('image/jpeg').send(jpeg);
    } catch { res.sendStatus(503); }
  });

  app.put('/api/profile-photo', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) return res.status(401).json({ error: 'Please sign in again.' });
    const user = store.getSnapshot().users.find(u => u.id === claims.userId);
    if (!user) return res.status(404).json({ error: 'Profile not found.' });
    const value = req.body?.photo;
    let bytes: Buffer | null = null;
    if (value !== null) {
      if (typeof value !== 'string' || value.length > 700000 || !value.startsWith('data:image/jpeg;base64,')) {
        return res.status(400).json({ error: 'Choose a smaller photo.' });
      }
      bytes = Buffer.from(value.slice(23), 'base64');
      if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length-2) !== 0xffd9) {
        return res.status(400).json({ error: 'Invalid photo. Try a different image.' });
      }
    }
    try {
      await store.savePhoto(user, crypto.randomUUID(), bytes);
      const updated = sanitizeUser(user);
      broadcast({ type: 'user:updated', payload: { user: updated } });
      res.json({ user: updated });
    } catch { res.status(503).json({ error: 'Photo could not be saved. Please retry.' }); }
  });

  // --- User Profiles & Blocking ---

  app.patch('/api/users/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (claims.userId !== req.params.id && !claims.admin) {
      res.status(403).json({ error: 'You can only edit your own profile.' });
      return;
    }

    const data = store.getSnapshot();
    const user = data.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    const body = req.body as Partial<StoredUserRecord>;
    const nextName = typeof body.name === 'string' ? body.name.trim() : user.name;
    const nextUsername =
      typeof body.username === 'string'
        ? body.username.trim().toLowerCase()
        : user.username;
    const nextEmail =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : user.email;
    const nextBio = typeof body.bio === 'string' ? body.bio.trim() : user.bio;
    const nextStatusText =
      typeof body.statusText === 'string'
        ? body.statusText.trim()
        : user.statusText;

    const validation = validateProfileInput({
      name: nextName,
      username: nextUsername,
      email: nextEmail,
      bio: nextBio,
      statusText: nextStatusText,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (
      data.users.some(
        (u) => u.id !== user.id && u.username.toLowerCase() === nextUsername
      )
    ) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    if (
      data.users.some(
        (u) => u.id !== user.id && u.email.toLowerCase() === nextEmail
      )
    ) {
      res.status(409).json({ error: 'That email is already in use.' });
      return;
    }

    const emailChanged = nextEmail !== user.email;
    user.name = nextName;
    user.username = nextUsername;
    user.email = nextEmail;
    if (emailChanged) {
      user.emailVerified = false;
    }
    user.bio = nextBio;
    user.statusText = nextStatusText;
    if (typeof body.role === 'string') user.role = body.role.trim().slice(0, 50);
    if (typeof body.location === 'string') {
      user.location = body.location.trim().slice(0, 60);
    }
    if (typeof body.avatarUrl === 'string') {
      user.avatarUrl = body.avatarUrl.trim();
    }
    if (typeof body.coverUrl === 'string') {
      user.coverUrl = body.coverUrl.trim().slice(0, 2048);
    }
    if (typeof body.showActiveStatus === 'boolean') {
      user.showActiveStatus = body.showActiveStatus;
    }
    user.lastSeenAt = Date.now();

    store.persist();
    const sanitized = sanitizeUser(user);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    broadcastPresence();
    res.json({ user: sanitized });
  });

  app.post('/api/users/:id/block', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.params.id === claims.userId) {
      res.status(400).json({ error: 'You cannot block your own account.' });
      return;
    }
    const data = store.getSnapshot();
    const caller = data.users.find((u) => u.id === claims.userId);
    const target = data.users.find((u) => u.id === req.params.id);
    if (!caller || !target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    caller.blockedUserIds = toggleStringMembership(
      caller.blockedUserIds ?? [],
      target.id
    );
    store.persist();

    const sanitized = sanitizeUser(caller);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    res.json({
      user: sanitized,
      blocked: caller.blockedUserIds.includes(target.id),
    });
  });

  // --- Notifications ---

  app.get('/api/notifications', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const items = data.notifications
      .filter((n) => n.recipientId === claims.userId)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ notifications: items });
  });

  app.delete('/api/notifications', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const before = data.notifications.length;
    data.notifications = data.notifications.filter((item) => item.recipientId !== claims.userId);
    const deletedCount = before - data.notifications.length;
    if (deletedCount > 0) store.persist();
    res.json({ ok: true, deletedCount });
  });

  app.post('/api/notifications/read', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { notificationId?: unknown };
    const targetId =
      typeof body.notificationId === 'string' ? body.notificationId : null;
    const data = store.getSnapshot();
    let changed = false;
    for (const notif of data.notifications) {
      if (
        notif.recipientId === claims.userId &&
        (!targetId || notif.id === targetId) &&
        !notif.read
      ) {
        notif.read = true;
        changed = true;
      }
    }
    if (changed) store.persist();
    res.json({ ok: true });
  });

  // Search for an account by exact email without exposing the address in directory results.
  app.get('/api/users/search', (req, res) => {
    if (!enforceRateLimit(req, res, 'users:email-search', 10, 5 * 60_000)) return;
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    if (!EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const data = store.getSnapshot();
    const requester = data.users.find((item) => item.id === claims.userId);
    const target = data.users.find((item) => item.email.toLowerCase() === email && item.emailVerified && !item.isSuspended);
    if (!requester || !target || target.id === requester.id ||
        (requester.blockedUserIds ?? []).includes(target.id) ||
        (target.blockedUserIds ?? []).includes(requester.id)) {
      res.status(404).json({ error: 'No available verified Chatter account found with that email.' });
      return;
    }
    const existing = data.friendRequests.find((item) =>
      (item.senderId === requester.id && item.recipientId === target.id) ||
      (item.senderId === target.id && item.recipientId === requester.id)
    );
    if (existing?.status === 'accepted') {
      res.status(409).json({ error: 'You are already contacts.' });
      return;
    }
    const user = sanitizeUser(target);
    user.email = '';
    user.blockedUserIds = [];
    res.json({ user });
  });

  // --- Friend / contact requests ---

  app.get('/api/friend-requests', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const friendRequests = store.getSnapshot().friendRequests.filter((item) => item.senderId === claims.userId || item.recipientId === claims.userId);
    res.json({ friendRequests });
  });

  app.post('/api/friend-requests/:userId', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const data = store.getSnapshot();
    const target = data.users.find((item) => item.id === req.params.userId);
    const sender = data.users.find((item) => item.id === claims.userId);
    if (!target || !sender || target.id === sender.id || target.isSuspended || sender.isSuspended) { res.status(400).json({ error: 'Invalid contact request.' }); return; }
    if ((sender.blockedUserIds ?? []).includes(target.id) || (target.blockedUserIds ?? []).includes(sender.id)) { res.status(403).json({ error: 'A blocked user cannot receive this request.' }); return; }
    const existing = data.friendRequests.find((item) => (item.senderId === sender.id && item.recipientId === target.id) || (item.senderId === target.id && item.recipientId === sender.id));
    if (existing?.status === 'accepted') { res.status(409).json({ error: 'You are already contacts.' }); return; }
    if (existing?.status === 'pending') { res.status(409).json({ error: existing.senderId === sender.id ? 'Request already sent.' : 'This person has already sent you a request.' }); return; }
    const request: FriendRequest = { id: `fr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, senderId: sender.id, recipientId: target.id, status: 'pending', createdAt: Date.now(), updatedAt: Date.now() };
    data.friendRequests.push(request);
    const alert={title:'New friend request',body:sender.name+' wants to connect on Chatter.'};
    void dispatchWebPushNotification(store,target.id,{...alert,tag:'friend:'+request.id,url:'/#people'});
    void sendFcmToUser(store,target.id,{...alert,data:{type:'friend_request'},priority:'high'});
    store.persist();
    res.status(201).json({ friendRequest: request });
  });

  app.post('/api/friend-requests/:id/respond', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const action = req.body?.action;
    if (action !== 'accept' && action !== 'reject') { res.status(400).json({ error: 'Choose accept or reject.' }); return; }
    const data = store.getSnapshot();
    const request = data.friendRequests.find((item) => item.id === req.params.id && item.recipientId === claims.userId && item.status === 'pending');
    if (!request) { res.status(404).json({ error: 'Pending request not found.' }); return; }
    request.status = action === 'accept' ? 'accepted' : 'rejected';
    request.updatedAt = Date.now();
    store.persist();
    if (action === 'accept') {
      const existing = data.conversations.find((item) => item.type === 'direct' && item.participantIds.length === 2 && item.participantIds.includes(request.senderId) && item.participantIds.includes(request.recipientId));
      if (!existing) {
        const conversation: Conversation = { id: `c_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, type: 'direct', participantIds: [request.senderId, request.recipientId], themeColor: '#0084FF', mutedBy: [], updatedAt: Date.now() };
        data.conversations.push(conversation);
        store.persist();
        broadcastToConversation(conversation.id, { type: 'conversation:created', payload: { conversation } });
      }
    }
    res.json({ friendRequest: request });
  });

  // --- Conversations & Messages ---

  app.post('/api/conversations', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as {
      participantIds?: unknown;
      title?: unknown;
      type?: unknown;
    };
    const rawIds = Array.isArray(body.participantIds)
      ? body.participantIds.filter((id): id is string => typeof id === 'string')
      : [];
    const uniqueIds = Array.from(new Set(rawIds));

    if (!uniqueIds.includes(claims.userId)) {
      res.status(403).json({ error: 'You must be a participant in the conversation.' });
      return;
    }
    if (uniqueIds.length < 2) {
      res.status(400).json({ error: 'At least 2 participants are required.' });
      return;
    }

    const data = store.getSnapshot();
    const validUsers = uniqueIds.every((id) =>
      data.users.some((u) => u.id === id)
    );
    if (!validUsers) {
      res.status(400).json({ error: 'One or more participants do not exist.' });
      return;
    }

    if (uniqueIds.some((id) => id !== claims.userId && !areContacts(claims.userId, id))) {
      res.status(403).json({ error: 'You can only start chats with accepted contacts. Send a contact request first.' });
      return;
    }

    const convType: 'direct' | 'group' =
      uniqueIds.length === 2 && body.type !== 'group' ? 'direct' : 'group';

    if (convType === 'direct') {
      const existing = data.conversations.find(
        (c) =>
          c.type === 'direct' &&
          c.participantIds.length === 2 &&
          uniqueIds.every((id) => c.participantIds.includes(id))
      );
      if (existing) {
        res.json({ conversation: existing, existing: true });
        return;
      }
    }

    const title =
      convType === 'group' && typeof body.title === 'string'
        ? body.title.trim().slice(0, 60)
        : undefined;

    const conversation: Conversation = {
      id: `c_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      type: convType,
      title,
      participantIds: uniqueIds,
      themeColor: '#0084FF',
      mutedBy: [],
      updatedAt: Date.now(),
    };

    data.conversations.push(conversation);
    store.persist();
    broadcastToConversation(conversation.id, { type: 'conversation:created', payload: { conversation } });
    res.status(201).json({ conversation, existing: false });
  });

  app.patch('/api/conversations/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const conversation = data.conversations.find((c) => c.id === req.params.id);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (!conversation.participantIds.includes(claims.userId)) {
      res.status(403).json({ error: 'Not a participant in this conversation.' });
      return;
    }

    const body = req.body as {
      themeColor?: unknown;
      title?: unknown;
      toggleMuteForUserId?: unknown;
    };

    if (
      typeof body.themeColor === 'string' &&
      VALID_THEME_COLORS.has(body.themeColor as ChatThemeColor)
    ) {
      conversation.themeColor = body.themeColor as ChatThemeColor;
    }
    if (conversation.type === 'group' && typeof body.title === 'string') {
      const nextTitle = body.title.trim().slice(0, 60);
      if (nextTitle.length >= 1) {
        conversation.title = nextTitle;
      }
    }
    if (body.toggleMuteForUserId === claims.userId) {
      conversation.mutedBy = toggleStringMembership(
        conversation.mutedBy,
        claims.userId
      );
    }

    store.persist();
    broadcastToConversation(conversation.id, { type: 'conversation:updated', payload: { conversation } });
    res.json({ conversation });
  });

  // Edit own message text
  app.patch('/api/messages/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const msg = data.messages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const conversation = data.conversations.find((item) => item.id === msg.conversationId);
    if (!isConversationParticipant(conversation, claims.userId)) {
      res.status(403).json({ error: 'Not a participant in this conversation.' });
      return;
    }
    if (msg.senderId !== claims.userId) {
      res.status(403).json({ error: 'You can only edit your own messages.' });
      return;
    }
    if (msg.isDeleted) {
      res.status(400).json({ error: 'Deleted messages cannot be edited.' });
      return;
    }
    const body = req.body as { text?: unknown };
    const nextText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!nextText || nextText.length > MAX_MESSAGE_LENGTH) {
      res.status(400).json({
        error: `Message text must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
      });
      return;
    }
    msg.text = nextText;
    msg.editedAt = Date.now();
    store.persist();
    broadcastToConversation(msg.conversationId, { type: 'message:updated', payload: { message: msg } });
    res.json({ message: msg });
  });

  // Unsend / delete own message (or admin remove)
  app.delete('/api/messages/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const msg = data.messages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const conversation = data.conversations.find((item) => item.id === msg.conversationId);
    if (!claims.admin && !isConversationParticipant(conversation, claims.userId)) {
      res.status(403).json({ error: 'Not a participant in this conversation.' });
      return;
    }
    if (msg.senderId !== claims.userId && !claims.admin) {
      res.status(403).json({ error: 'Not authorized to remove this message.' });
      return;
    }
    msg.text = '';
    msg.imageUrl = undefined;
    msg.imageCaption = undefined;
    msg.isDeleted = true;
    msg.editedAt = Date.now();
    if (claims.admin && msg.senderId !== claims.userId) {
      recordAuditLog(
        claims.userId,
        'message:removed',
        msg.id,
        `Removed message sent by ${msg.senderId}`
      );
    }
    store.persist();
    broadcastToConversation(msg.conversationId, { type: 'message:updated', payload: { message: msg } });
    res.json({ message: msg });
  });

  // --- 24-hour Stories ---
  const canViewStory = (story: StoryPost, viewerId: string): boolean => {
    if (story.authorId === viewerId) return true;
    const data = store.getSnapshot();
    const author = data.users.find((user) => user.id === story.authorId);
    const viewer = data.users.find((user) => user.id === viewerId);
    if (!author || !viewer || (author.blockedUserIds ?? []).includes(viewerId) || (viewer.blockedUserIds ?? []).includes(story.authorId)) return false;
    return areContacts(story.authorId, viewerId);
  };

  app.get('/api/stories', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const data = store.getSnapshot();
    const now = Date.now();
    const active = data.stories.filter((story) => story.expiresAt > now);
    if (active.length !== data.stories.length) { data.stories = active; store.persist(); }
    res.json({ stories: active.filter((story) => canViewStory(story, claims.userId)) });
  });

  app.post('/api/stories', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const body = req.body as { imageUrl?: unknown };
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    if (!imageUrl || imageUrl.length > 2048 || !(imageUrl.startsWith('/api/uploads/') || /^https:\/\//i.test(imageUrl))) {
      res.status(400).json({ error: 'Please upload a valid story photo.' }); return;
    }
    const now = Date.now();
    const story: StoryPost = {
      id: `story_${now}_${crypto.randomBytes(4).toString('hex')}`,
      authorId: claims.userId,
      imageUrl,
      createdAt: now,
      expiresAt: now + 24 * 60 * 60_000,
      viewerIds: [],
      reactions: [],
    };
    const data = store.getSnapshot();
    data.stories = [...(data.stories ?? []).filter((item) => item.expiresAt > now), story];
    store.persist();
    res.status(201).json({ story });
  });

  app.post('/api/stories/:id/view', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const data = store.getSnapshot();
    const story = (data.stories ?? []).find((item) => item.id === req.params.id && item.expiresAt > Date.now());
    if (!story || !canViewStory(story, claims.userId)) { res.status(404).json({ error: 'Story not found.' }); return; }
    if (story.authorId !== claims.userId && !story.viewerIds.includes(claims.userId)) {
      story.viewerIds.push(claims.userId);
      store.persist();
    }
    res.json({ viewed: true, viewerIds: story.viewerIds });
  });


  app.post('/api/stories/:id/react', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const data = store.getSnapshot();
    const story = (data.stories ?? []).find((item) => item.id === req.params.id && item.expiresAt > Date.now());
    if (!story || !canViewStory(story, claims.userId)) { res.status(404).json({ error: 'Story not found.' }); return; }
    const body = req.body as { emoji?: unknown };
    const allowed = new Set(['❤️', '😂', '😮', '🔥', '👏']);
    const emoji = typeof body.emoji === 'string' ? body.emoji : '';
    if (!allowed.has(emoji)) { res.status(400).json({ error: 'Choose a supported story reaction.' }); return; }
    const reactions = story.reactions ?? [];
    const existing = reactions.find((item) => item.userId === claims.userId);
    story.reactions = existing?.emoji === emoji
      ? reactions.filter((item) => item.userId !== claims.userId)
      : [...reactions.filter((item) => item.userId !== claims.userId), { userId: claims.userId, emoji }];
    if (existing?.emoji !== emoji) {
      const actor = data.users.find((user) => user.id === claims.userId);
      emitNotification({
        recipientId: story.authorId,
        actorId: claims.userId,
        type: 'story_reaction',
        targetType: 'story',
        targetId: story.id,
        previewText: `${actor?.name ?? 'Someone'} reacted ${emoji} to your Story.`,
      });
    }
    store.persist();
    res.json({ story });
  });

  app.delete('/api/stories/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) { res.status(401).json({ error: 'Authentication required.' }); return; }
    const data = store.getSnapshot();
    const index = (data.stories ?? []).findIndex((item) => item.id === req.params.id && item.authorId === claims.userId);
    if (index < 0) { res.status(404).json({ error: 'Story not found.' }); return; }
    data.stories.splice(index, 1);
    store.persist();
    res.json({ deleted: true });
  });

  // --- News Feed Routes ---

  app.post('/api/feed', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Sign in to publish to the News Feed.' });
      return;
    }
    const body = req.body as {
      text?: unknown;
      imageUrl?: unknown;
      locationTag?: unknown;
      audience?: unknown;
    };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const imageUrl =
      typeof body.imageUrl === 'string' ? body.imageUrl.trim() : undefined;
    const locationTag =
      typeof body.locationTag === 'string'
        ? body.locationTag.trim().slice(0, 60)
        : undefined;
    const audience: PostAudience =
      body.audience === 'contacts' ? 'contacts' : 'public';

    const validation = validateFeedPostPayload(text, imageUrl);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const post: FeedPost = {
      id: `p_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      authorId: claims.userId,
      text,
      imageUrl: imageUrl || undefined,
      locationTag: locationTag || undefined,
      audience,
      createdAt: Date.now(),
      likes: [],
      comments: [],
    };

    const data = store.getSnapshot();
    const author = data.users.find((u) => u.id === claims.userId);
    data.feedPosts.unshift(post);

    notifyMentionedUsers({
      text,
      actorId: claims.userId,
      targetType: 'post',
      targetId: post.id,
      previewText: `${author?.name ?? 'Someone'} mentioned you in a post: "${text}"`,
    });

    store.persist();
    broadcast({ type: 'feed:post:created', payload: { post } });
    res.status(201).json({ post });
  });

  app.patch('/api/feed/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const post = data.feedPosts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (post.authorId !== claims.userId) {
      res.status(403).json({ error: 'You can only edit your own posts.' });
      return;
    }

    const body = req.body as {
      text?: unknown;
      locationTag?: unknown;
      audience?: unknown;
    };
    const nextText = typeof body.text === 'string' ? body.text.trim() : post.text;
    const validation = validateFeedPostPayload(nextText, post.imageUrl);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    post.text = nextText;
    if (typeof body.locationTag === 'string') {
      post.locationTag = body.locationTag.trim().slice(0, 60) || undefined;
    }
    if (body.audience === 'contacts' || body.audience === 'public') {
      post.audience = body.audience;
    }
    post.editedAt = Date.now();
    store.persist();
    broadcast({ type: 'feed:post:updated', payload: { post } });
    res.json({ post });
  });

  app.post('/api/feed/:id/like', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const post = data.feedPosts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const wasLiked = post.likes.includes(claims.userId);
    post.likes = toggleStringMembership(post.likes, claims.userId);
    if (!wasLiked) {
      const actor = data.users.find((u) => u.id === claims.userId);
      emitNotification({
        recipientId: post.authorId,
        actorId: claims.userId,
        type: 'like',
        targetType: 'post',
        targetId: post.id,
        previewText: `${actor?.name ?? 'Someone'} liked your News Feed post.`,
      });
    }
    store.persist();
    broadcast({ type: 'feed:post:updated', payload: { post } });
    res.json({ post });
  });

  app.post('/api/feed/:id/comments', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > MAX_COMMENT_LENGTH) {
      res.status(400).json({
        error: `Comment must be between 1 and ${MAX_COMMENT_LENGTH} characters.`,
      });
      return;
    }

    const data = store.getSnapshot();
    const post = data.feedPosts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const comment: FeedComment = {
      id: `fc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      authorId: claims.userId,
      text,
      createdAt: Date.now(),
    };
    post.comments.push(comment);

    const actor = data.users.find((u) => u.id === claims.userId);
    const mentioned = notifyMentionedUsers({
      text,
      actorId: claims.userId,
      targetType: 'post',
      targetId: post.id,
      previewText: `${actor?.name ?? 'Someone'} mentioned you in a comment: "${text}"`,
    });
    if (!mentioned.has(post.authorId)) {
      emitNotification({
        recipientId: post.authorId,
        actorId: claims.userId,
        type: 'comment',
        targetType: 'post',
        targetId: post.id,
        previewText: `${actor?.name ?? 'Someone'} commented: "${text}"`,
      });
    }

    store.persist();
    broadcast({ type: 'feed:post:updated', payload: { post } });
    res.status(201).json({ post });
  });

  app.delete('/api/feed/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const data = store.getSnapshot();
    const index = data.feedPosts.findIndex((p) => p.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const post = data.feedPosts[index];
    if (post.authorId !== claims.userId && !claims.admin) {
      res.status(403).json({ error: 'Not authorized to remove this post.' });
      return;
    }
    data.feedPosts.splice(index, 1);
    if (claims.admin && post.authorId !== claims.userId) {
      recordAuditLog(
        claims.userId,
        'post:deleted',
        post.id,
        `Removed post by ${post.authorId}`
      );
    }
    store.persist();
    broadcast({ type: 'feed:post:deleted', payload: { postId: post.id } });
    res.json({ deleted: true, postId: post.id });
  });

  // --- Content & User Reporting ---

  app.post('/api/reports', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as {
      targetType?: unknown;
      targetId?: unknown;
      reason?: unknown;
      details?: unknown;
    };
    const targetType =
      body.targetType === 'post' ||
      body.targetType === 'message' ||
      body.targetType === 'user'
        ? body.targetType
        : null;
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    const reason = VALID_REPORT_REASONS.has(body.reason as ReportReason)
      ? (body.reason as ReportReason)
      : 'other';
    const details =
      typeof body.details === 'string' ? body.details.trim().slice(0, 300) : '';

    if (!targetType || !targetId) {
      res.status(400).json({ error: 'Valid report target is required.' });
      return;
    }

    const data = store.getSnapshot();
    let targetOwnerId: string | undefined;
    let targetPreview = '';

    if (targetType === 'post') {
      const post = data.feedPosts.find((p) => p.id === targetId);
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      targetOwnerId = post.authorId;
      targetPreview = post.text || 'Photo post';
    } else if (targetType === 'message') {
      const msg = data.messages.find((m) => m.id === targetId);
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      targetOwnerId = msg.senderId;
      targetPreview = msg.text || (msg.imageUrl ? 'Photo message' : 'Message');
    } else {
      const user = data.users.find((u) => u.id === targetId);
      if (!user) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      targetOwnerId = user.id;
      targetPreview = `${user.name} (@${user.username})`;
    }

    const report: ModerationReport = {
      id: `rep_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      reporterId: claims.userId,
      targetType,
      targetId,
      targetOwnerId,
      targetPreview: targetPreview.slice(0, 140),
      reason,
      details: details || undefined,
      status: 'pending',
      createdAt: Date.now(),
    };

    data.reports.unshift(report);
    const reporter = data.users.find((u) => u.id === claims.userId);
    for (const adminUser of data.users) {
      if (adminUser.appRole === 'admin') {
        emitNotification({
          recipientId: adminUser.id,
          actorId: claims.userId,
          type: 'report',
          targetType: 'admin',
          targetId: report.id,
          previewText: `${reporter?.name ?? 'Member'} reported a ${targetType} (${reason}).`,
        });
      }
    }
    store.persist();
    res.status(201).json({ report });
  });

  // --- Admin Console, Moderation Queue, Audit Logs & Export ---

  app.get('/api/admin/status', (req, res) => {
    const claims = authenticateRequest(req);
    const envPasscodeSet = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );
    res.json({
      configured: isAdminPasscodeConfigured(),
      envOverride: envPasscodeSet,
      unlocked: Boolean(claims?.admin),
    });
  });

  app.post('/api/admin/claim-passcode', (req, res) => {
    if (!enforceRateLimit(req, res, 'admin:claim', 8, 5 * 60_000)) return;
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Sign in first before claiming Admin access.' });
      return;
    }
    if (isAdminPasscodeConfigured()) {
      res.status(409).json({
        error: 'Admin passcode is already configured. Enter it to unlock.',
      });
      return;
    }
    const body = req.body as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 6) {
      res
        .status(400)
        .json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }

    const data = store.getSnapshot();
    data.adminPasscodeHash = hashSecret(passcode);
    const currentUser = data.users.find((u) => u.id === claims.userId);
    if (currentUser) {
      currentUser.appRole = 'admin';
      broadcast({
        type: 'user:updated',
        payload: { user: sanitizeUser(currentUser) },
      });
    }
    recordAuditLog(
      claims.userId,
      'admin:passcode_claimed',
      'Admin Console',
      'First-run admin passcode claimed and enabled.'
    );
    store.persist();

    const adminToken = signSessionToken({
      userId: claims.userId,
      tokenVersion: currentUser?.tokenVersion ?? claims.tokenVersion,
      admin: true,
    });
    res.status(201).json({ adminToken });
  });

  app.post('/api/admin/unlock', (req, res) => {
    if (!enforceRateLimit(req, res, 'admin:unlock', 10, 5 * 60_000)) return;
    const claims = authenticateRequest(req);
    if (!claims) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const data = store.getSnapshot();

    let valid = false;
    if (envPasscode && envPasscode.length > 0) {
      const a = Buffer.from(passcode, 'utf-8');
      const b = Buffer.from(envPasscode, 'utf-8');
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (data.adminPasscodeHash) {
      valid = verifySecret(passcode, data.adminPasscodeHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    const adminToken = signSessionToken({
      userId: claims.userId,
      tokenVersion: claims.tokenVersion,
      admin: true,
    });
    res.json({ adminToken });
  });

  app.get('/api/admin/overview', async (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    const disk = await getUploadStorageStats();
    const envPasscodeSet = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );
    const productionStatus: AdminProductionStatus = {
      dbEngine: 'neon-postgres',
      objectStorageDriver: disk.driver,
      emailProvider: process.env.RESEND_API_KEY?.trim() ? 'resend' : 'preview',
      vapidConfigured: isVapidEnvConfigured(),
      adminPasscodeSource: envPasscodeSet
        ? 'env'
        : data.adminPasscodeHash
          ? 'claimed'
          : 'unset',
    };
    res.setHeader('Cache-Control','no-store');
    const overview: AdminOverview = {
      health:await store.healthSummary().catch(()=>undefined),
      activeSocketCount: wss.clients.size,
      pendingReportCount: data.reports.filter((r) => r.status === 'pending').length,
      verifiedUserCount: data.users.filter((u) => Boolean(u.emailVerified)).length,
      uploadCount: disk.uploadCount,
      uploadBytes: disk.uploadBytes,
      pushSubscriptionCount: store.countPushSubscriptions(),
      productionStatus,
    };
    res.json({
      overview,
      reports: data.reports,
      auditLogs: data.auditLogs,
    });
  });

  app.patch('/api/admin/reports/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    const report = data.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const body = req.body as { action?: unknown; note?: unknown };
    const action =
      body.action === 'dismiss' ||
      body.action === 'remove_content' ||
      body.action === 'suspend_user'
        ? body.action
        : 'dismiss';
    const note =
      typeof body.note === 'string' ? body.note.trim().slice(0, 160) : '';

    if (action === 'remove_content') {
      if (report.targetType === 'post') {
        const idx = data.feedPosts.findIndex((p) => p.id === report.targetId);
        if (idx !== -1) {
          data.feedPosts.splice(idx, 1);
          broadcast({
            type: 'feed:post:deleted',
            payload: { postId: report.targetId },
          });
        }
      } else if (report.targetType === 'message') {
        const msg = data.messages.find((m) => m.id === report.targetId);
        if (msg) {
          msg.text = '';
          msg.imageUrl = undefined;
          msg.imageCaption = undefined;
          msg.isDeleted = true;
          msg.editedAt = Date.now();
          broadcastToConversation(msg.conversationId, { type: 'message:updated', payload: { message: msg } });
        }
      }
      report.status = 'resolved';
      report.resolutionNote = note || 'Reported content removed.';
    } else if (action === 'suspend_user' && report.targetOwnerId) {
      if (report.targetOwnerId === claims.userId) {
        res.status(400).json({ error: 'Cannot suspend your own account.' });
        return;
      }
      const targetUser = data.users.find((u) => u.id === report.targetOwnerId);
      if (targetUser) {
        targetUser.isSuspended = true;
        targetUser.tokenVersion += 1;
        broadcast({
          type: 'user:updated',
          payload: { user: sanitizeUser(targetUser) },
        });
        broadcastPresence();
      }
      report.status = 'resolved';
      report.resolutionNote = note || 'Reported user suspended.';
    } else {
      report.status = 'dismissed';
      report.resolutionNote = note || 'Report dismissed.';
    }

    report.resolvedBy = claims.userId;
    report.resolvedAt = Date.now();

    recordAuditLog(
      claims.userId,
      `report:${action}`,
      `${report.targetType}:${report.targetId}`,
      report.resolutionNote
    );
    store.persist();
    res.json({ report });
  });

  app.patch('/api/admin/users/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    const target = data.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const body = req.body as {
      appRole?: unknown;
      isSuspended?: unknown;
    };

    const changes: string[] = [];
    if (
      (body.appRole === 'admin' || body.appRole === 'member') &&
      body.appRole !== target.appRole
    ) {
      target.appRole = body.appRole;
      changes.push(`role -> ${body.appRole}`);
    }
    if (
      typeof body.isSuspended === 'boolean' &&
      body.isSuspended !== Boolean(target.isSuspended)
    ) {
      if (target.id === claims.userId && body.isSuspended) {
        res.status(400).json({ error: 'You cannot suspend your own active account.' });
        return;
      }
      target.isSuspended = body.isSuspended;
      if (body.isSuspended) {
        target.tokenVersion += 1;
      }
      changes.push(body.isSuspended ? 'account suspended' : 'account restored');
    }

    if (changes.length > 0) {
      recordAuditLog(
        claims.userId,
        'user:updated',
        `${target.name} (@${target.username})`,
        changes.join(', ')
      );
    }

    store.persist();
    const sanitized = sanitizeUser(target);
    broadcast({ type: 'user:updated', payload: { user: sanitized } });
    broadcastPresence();
    res.json({ user: sanitized });
  });

  app.post('/api/admin/users/:id/reset-code', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    const target = data.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    target.resetCodeHash = hashSecret(code);
    target.resetCodeExpiresAt = Date.now() + 15 * 60_000;
    recordAuditLog(
      claims.userId,
      'user:reset_code_issued',
      `${target.name} (@${target.username})`,
      `Issued 15-minute password reset code for ${target.email}`
    );
    store.persist();

    res.json({
      email: target.email,
      code,
      expiresAt: target.resetCodeExpiresAt,
    });
  });

  app.delete('/api/admin/posts/:id', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    const index = data.feedPosts.findIndex((p) => p.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const [removed] = data.feedPosts.splice(index, 1);
    recordAuditLog(
      claims.userId,
      'post:deleted',
      removed.id,
      `Deleted feed post by ${removed.authorId}`
    );
    store.persist();
    broadcast({ type: 'feed:post:deleted', payload: { postId: removed.id } });
    res.json({ deleted: true, postId: removed.id });
  });

  app.get('/api/admin/export', (req, res) => {
    const claims = authenticateRequest(req);
    if (!claims || !claims.admin) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const data = store.getSnapshot();
    recordAuditLog(
      claims.userId,
      'workspace:exported',
      'Backup Snapshot',
      'Downloaded sanitized workspace JSON backup.'
    );
    store.persist();

    res.json({
      exportedAt: new Date().toISOString(),
      users: data.users.map(sanitizeUser),
      conversations: data.conversations,
      messages: data.messages,
      feedPosts: data.feedPosts,
      reports: data.reports,
      auditLogs: data.auditLogs,
    });
  });

  // WebSocket clients are blocked until a valid session is identified.
  // Keep quiet signaling sockets active during long peer-to-peer calls.
  const lastPong=new WeakMap<WebSocket,number>();
  const heartbeat=setInterval(()=>{
    for(const client of wss.clients){
      if(client.readyState!==WebSocket.OPEN)continue;
      if(Date.now()-(lastPong.get(client)??Date.now())>90000){client.terminate();continue;}
      client.ping();
    }
  },25000);
  heartbeat.unref();
  wss.once('close',()=>clearInterval(heartbeat));
  wss.on('connection', (ws) => {
    lastPong.set(ws,Date.now());
    ws.on('pong',()=>lastPong.set(ws,Date.now()));
    const authTimeout = setTimeout(() => {
      if (!socketToUser.has(ws)) ws.close(1008, 'Authentication required.');
    }, 15_000);
    ws.on('message', (raw) => {
      let event: WsClientEvent;
      try {
        event = JSON.parse(raw.toString()) as WsClientEvent;
      } catch {
        return;
      }

      const data = store.getSnapshot();

      if (event.type === 'auth:identify') {
        const claims = verifySessionToken(event.token);
        const user = claims ? data.users.find((candidate) => candidate.id === claims.userId) : undefined;
        if (!claims || !user || !user.emailVerified || user.isSuspended || user.tokenVersion !== claims.tokenVersion) {
          socketToUser.delete(ws);
          ws.close(1008, 'Invalid session.');
          return;
        }
        clearTimeout(authTimeout);
        socketToUser.set(ws, user.id);
        // Restore a still-ringing call after a notification opens a sleeping app.
        for (const [callId,call] of pendingCalls) {
          if (call.recipientId !== user.id || !areContacts(call.callerId,user.id)) continue;
          ws.send(JSON.stringify({type:'call:invite',payload:{
            callId,conversationId:call.conversationId,fromUserId:call.callerId,media:call.media,
          }} satisfies WsServerEvent));
          break;
        }
        user.lastSeenAt = Date.now();
        broadcastPresence();
        ws.send(JSON.stringify({ type: 'live:list', payload: { rooms: getPublicLiveRooms() } } satisfies WsServerEvent));
        for (const room of ludoRooms.values()) {
          if (room.players.some((player) => player.userId === user.id)) {
            ws.send(JSON.stringify({ type: 'ludo:room', payload: { room } } satisfies WsServerEvent));
          }
        }
        return;
      }

      const authedUserId = socketToUser.get(ws);
      if (!authedUserId) {
        ws.close(1008, 'Authentication required.');
        return;
      }

      if (event.type === 'ludo:voice') {
        const packet = event.payload;
        if (packet?.action === 'leave') { dropVoice(ws); return; }
        const room = ludoRooms.get(packet?.roomId);
        if (!room?.players.some(p => p.userId === authedUserId)) return;
        const roomId = room.id;
        if (packet.action === 'join') {
          if (speakers.has(ws)) return;
          if ([...speakers.values()].some(p => p.userId === authedUserId)) {
            ws.send(JSON.stringify({type:'ludo:voice',payload:{roomId,action:'busy'}}));
            return;
          }
          speakers.set(ws, { roomId, userId:authedUserId });
          for (const [other, member] of speakers) {
            if (other !== ws && member.roomId === roomId && other.readyState === WebSocket.OPEN)
              other.send(JSON.stringify({type:'ludo:voice',payload:{roomId,action:'join',peer:authedUserId}}));
          }
          return;
        }
        if (speakers.get(ws)?.roomId !== roomId || speakers.get(ws)?.userId !== authedUserId ||
            !['offer','answer','ice'].includes(packet.action) || JSON.stringify(packet).length > 32000) return;
        for (const [other, member] of speakers) {
          if (other !== ws && member.roomId === roomId && member.userId === packet.peer && other.readyState === WebSocket.OPEN)
            other.send(JSON.stringify({type:'ludo:voice',payload:{roomId,action:packet.action,peer:authedUserId,sdp:packet.sdp,ice:packet.ice}}));
        }
        return;
      }
      if(event.type==='ludo:rules'){
        const room=ludoRooms.get(event.payload?.roomId);
        if(room && room.hostId===authedUserId && room.status==='waiting'){
          room.rules=readRules(event.payload.rules);
          room.updatedAt=Date.now();
          sendLudoRoom(room);
        }
        return;
      }
      if (event.type === 'ludo:mode') {
        const room = ludoRooms.get(event.payload?.roomId);
        if (room && room.hostId === authedUserId && room.status === 'waiting') {
          room.sprint = event.payload.sprint === true;
          sendLudoRoom(room);
        }
        return;
      }
      if (event.type === 'ludo:create') {
        if (findLudoRoomForUser(authedUserId)) {
          sendLudoError(ws, 'Leave your current Ludo room before creating another.');
          return;
        }
        const creator = data.users.find((user) => user.id === authedUserId);
        if (!creator) return;
        if (ludoRooms.size >= 100) {
          const cutoff = Date.now() - 6 * 60 * 60_000;
          for (const [id, room] of ludoRooms) if (room.updatedAt < cutoff) { ludoRooms.delete(id); store.deleteLudoRoom(id); }
        }
        if (ludoRooms.size >= 100) {
          sendLudoError(ws, 'Too many active Ludo rooms. Try again in a moment.');
          return;
        }
        let code = makeLudoCode();
        while ([...ludoRooms.values()].some((room) => room.code === code)) code = makeLudoCode();
        const now = Date.now();
        const room: LudoRoom = {
          id: crypto.randomUUID(), code, hostId: authedUserId, status: 'waiting',
          players: [{ userId: authedUserId, name: creator.name, color: ludoColors[0], tokens: [-1, -1, -1, -1] }],
          turnIndex: 0, dice: null, movableTokenIndexes: [], chat: [],
          statusMessage: 'Invite friends to join. The host can start when at least two players are ready.',
          createdAt: now, updatedAt: now,
        };
        ludoRooms.set(room.id, room);
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:join') {
        const code = typeof event.payload?.code === 'string' ? event.payload.code.trim().toUpperCase() : '';
        if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
          sendLudoError(ws, 'Enter a valid 6-character room code.');
          return;
        }
        if (findLudoRoomForUser(authedUserId)) {
          sendLudoError(ws, 'You are already in a Ludo room.');
          return;
        }
        const room = [...ludoRooms.values()].find((candidate) => candidate.code === code);
        if (!room || room.status !== 'waiting') {
          sendLudoError(ws, 'Room not found or the game has already started.');
          return;
        }
        if (room.players.length >= 4) {
          sendLudoError(ws, 'This room is full.');
          return;
        }
        const joining = data.users.find((user) => user.id === authedUserId);
        if (!joining || joining.isSuspended) return;
        const blocked = room.players.some((player) => {
          const member = data.users.find((user) => user.id === player.userId);
          return (joining.blockedUserIds ?? []).includes(player.userId) ||
            (member?.blockedUserIds ?? []).includes(authedUserId);
        });
        if (blocked) {
          sendLudoError(ws, 'You cannot join this room because of a block setting.');
          return;
        }
        room.players.push({
          userId: joining.id, name: joining.name, color: ludoColors.find(c => !room.players.some(p=>p.color===c))!,
          tokens: [-1, -1, -1, -1],
        });
        room.statusMessage = joining.name + ' joined the room.';
        room.updatedAt = Date.now();
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:invite') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        const targetId = event.payload?.targetUserId;
        const sender = data.users.find((user) => user.id === authedUserId);
        const target = typeof targetId === 'string' ? data.users.find((user) => user.id === targetId) : undefined;
        if (!room || !room.players.some((player) => player.userId === authedUserId) || !sender || !target ||
            target.id === authedUserId || room.status !== 'waiting' || room.players.length >= 4) {
          sendLudoError(ws, 'This invitation cannot be sent.');
          return;
        }
        if (!areContacts(authedUserId, target.id) ||
            (sender.blockedUserIds ?? []).includes(target.id) ||
            (target.blockedUserIds ?? []).includes(authedUserId)) {
          sendLudoError(ws, 'You can invite accepted Chatter contacts only.');
          return;
        }
        const delivered = sendToUser(target.id, {
          type: 'ludo:invite-received',
          payload: { roomId: room.id, roomCode: room.code, fromUser: { id: sender.id, name: sender.name, avatarUrl: sender.avatarUrl } },
        });
        if (!delivered) sendLudoError(ws, 'Your friend is offline. Ask them to open Chatter before inviting.');
        else {
          room.statusMessage = 'Invitation sent to ' + target.name + '.';
          room.updatedAt = Date.now();
          sendLudoRoom(room);
        }
        return;
      }

      if (event.type === 'ludo:start') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        if (!room || room.hostId !== authedUserId) {
          sendLudoError(ws, 'Only the room host can start the game.');
          return;
        }
        if ((room.status !== 'waiting' && !room.winnerId) || room.players.length < 2) {
          sendLudoError(ws, 'At least two players must join before starting.');
          return;
        }
        room.status = 'playing';
        room.sixes = 0;
        room.lastRoll = undefined;
        room.players.forEach((player) => { player.tokens = [room.sprint ? 0 : -1, -1, -1, -1]; });
        room.turnIndex = 0;
        room.dice = null;
        room.movableTokenIndexes = [];
        room.winnerId = undefined;
        room.statusMessage = 'Game started! ' + room.players[0].name + ' rolls first.';
        room.updatedAt = Date.now();
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:roll') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        if (!room || room.status !== 'playing' || room.winnerId ||
            room.players[room.turnIndex]?.userId !== authedUserId || room.dice !== null) {
          sendLudoError(ws, 'It is not your turn to roll.');
          return;
        }
        Object.assign(room,rollDice(room,crypto.randomInt(1,7)));
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:move') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        const tokenIndex = event.payload.tokenIndex;
        if (!room || room.status !== 'playing' || room.winnerId ||
            room.players[room.turnIndex]?.userId !== authedUserId ||
            room.dice === null || !Number.isInteger(tokenIndex) ||
            !room.movableTokenIndexes.includes(tokenIndex)) {
          sendLudoError(ws, 'That token cannot move. Wait for your turn and roll first.');
          return;
        }
        Object.assign(room,movePiece(room,tokenIndex));
        if (room.winnerId) {
          void store.recordGame('ludo',room.winnerId,1,'room:'+room.id+':'+room.rollId+':'+room.updatedAt)
            .catch(()=>console.warn('Could not save the Ludo win.'));
        }
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:chat') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        const text = typeof event.payload?.text === 'string' ? event.payload.text.trim() : '';
        if (!room || !room.players.some((player) => player.userId === authedUserId) || !text || text.length > 240) return;
        const sender = data.users.find((user) => user.id === authedUserId);
        if (!sender) return;
        room.chat.push({ id: crypto.randomUUID(), userId: sender.id, userName: sender.name, text, createdAt: Date.now() });
        room.chat = room.chat.slice(-60);
        room.updatedAt = Date.now();
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'ludo:leave') {
        const room = ludoRooms.get(event.payload?.roomId ?? '');
        if (!room) return;
        const leavingIndex = room.players.findIndex((player) => player.userId === authedUserId);
        if (leavingIndex < 0) return;
        for (const [socket, member] of speakers) if (member.userId === authedUserId) dropVoice(socket);
        room.players.splice(leavingIndex, 1);
        if (room.players.length === 0) {
          ludoRooms.delete(room.id);
          store.deleteLudoRoom(room.id);
          sendToUser(authedUserId, { type: 'ludo:room-closed', payload: { roomId: room.id } });
          return;
        }
        if (room.hostId === authedUserId) room.hostId = room.players[0].userId;
        if (leavingIndex === room.turnIndex) { room.sixes = 0; room.dice = null; room.movableTokenIndexes = []; }
        if (leavingIndex < room.turnIndex) room.turnIndex -= 1;
        room.turnIndex %= room.players.length;
        if (room.status === 'playing' && room.players.length < 2) {
          room.status = 'waiting';
          room.players.forEach((player) => { player.tokens = [-1, -1, -1, -1]; });
          room.dice = null;
          room.movableTokenIndexes = [];
          room.winnerId = undefined;
        }
        room.statusMessage = 'A player left. ' + (room.status === 'waiting' ? 'Invite another friend to continue.' : 'The game continues.');
        room.updatedAt = Date.now();
        sendToUser(authedUserId, { type: 'ludo:room-closed', payload: { roomId: room.id } });
        sendLudoRoom(room);
        return;
      }

      if (event.type === 'live:list') {
        ws.send(JSON.stringify({ type: 'live:list', payload: { rooms: getPublicLiveRooms() } } satisfies WsServerEvent));
        return;
      }

      if (event.type === 'live:start') {
        const title = typeof event.payload?.title === 'string' ? event.payload.title.trim().slice(0, 80) : '';
        if (!title) {
          ws.send(JSON.stringify({ type: 'live:error', payload: { message: 'Add a title before going live.' } } satisfies WsServerEvent));
          return;
        }
        if ([...liveRooms.values()].some(({ room }) => room.hostId === authedUserId)) {
          ws.send(JSON.stringify({ type: 'live:error', payload: { message: 'You already have an active live stream.' } } satisfies WsServerEvent));
          return;
        }
        const host = data.users.find((user) => user.id === authedUserId);
        if (!host) return;
        const room: LiveRoom = { id: crypto.randomUUID(), title, hostId: authedUserId, hostName: host.name, viewerIds: [], startedAt: Date.now(), feedComments: [], reactionUserIds: {} };
        liveRooms.set(room.id, { room, participants: new Set([authedUserId]), pendingRequests: new Set() });
        broadcast({ type: 'live:started', payload: { room } });
        broadcastLiveRooms();
        return;
      }

      if (event.type === 'live:join') {
        const entry = liveRooms.get(event.payload?.roomId);
        if (!entry || entry.room.hostId === authedUserId || entry.participants.has(authedUserId)) return;
        const host = data.users.find((user) => user.id === entry.room.hostId);
        const viewer = data.users.find((user) => user.id === authedUserId);
        if (!host || !viewer || (host.blockedUserIds ?? []).includes(authedUserId) || (viewer.blockedUserIds ?? []).includes(host.id)) {
          ws.send(JSON.stringify({ type: 'live:error', payload: { message: 'You cannot watch this live stream.' } } satisfies WsServerEvent));
          return;
        }
        if (entry.room.viewerIds.length >= 3) {
          ws.send(JSON.stringify({ type: 'live:error', payload: { message: 'This free live stream is full. Try again later.' } } satisfies WsServerEvent));
          return;
        }
        entry.participants.add(authedUserId);
        if (!entry.room.viewerIds.includes(authedUserId)) entry.room.viewerIds.push(authedUserId);
        sendToUser(authedUserId, { type: 'live:joined', payload: { room: { ...entry.room, viewerIds: [...entry.room.viewerIds] } } });
        sendToUser(entry.room.hostId, { type: 'live:peer-joined', payload: { roomId: entry.room.id, userId: authedUserId } });
        broadcastLiveRooms();
        return;
      }

      if (event.type === 'live:leave') {
        const entry = liveRooms.get(event.payload?.roomId);
        if (!entry) return;
        if (entry.room.hostId === authedUserId) {
          liveRooms.delete(entry.room.id);
          for (const userId of entry.participants) sendToUser(userId, { type: 'live:ended', payload: { roomId: entry.room.id } });
        } else if (entry.participants.delete(authedUserId)) {
          entry.room.viewerIds = entry.room.viewerIds.filter((id) => id !== authedUserId);
          sendToUser(entry.room.hostId, { type: 'live:peer-left', payload: { roomId: entry.room.id, userId: authedUserId } });
        }
        broadcastLiveRooms();
        return;
      }

      if (event.type === 'live:signal') {
        const entry = liveRooms.get(event.payload?.roomId);
        const targetId = event.payload?.targetUserId;
        if (!entry || !targetId || !entry.participants.has(authedUserId) || !entry.participants.has(targetId)) return;
        if (event.payload.description && (event.payload.description.type !== 'offer' && event.payload.description.type !== 'answer')) return;
        sendToUser(targetId, { type: 'live:signal', payload: { roomId: entry.room.id, fromUserId: authedUserId, description: event.payload.description, candidate: event.payload.candidate } });
        return;
      }

      if (event.type === 'live:react') {
        const entry = liveRooms.get(event.payload?.roomId);
        const emoji = typeof event.payload?.emoji === 'string' ? event.payload.emoji : '';
        if (!entry || !['❤️', '👍', '😂', '😮', '🔥'].includes(emoji)) return;
        const users = entry.room.reactionUserIds[emoji] ?? [];
        entry.room.reactionUserIds[emoji] = users.includes(authedUserId)
          ? users.filter((id) => id !== authedUserId)
          : [...users, authedUserId];
        broadcast({ type: 'live:reaction', payload: { roomId: entry.room.id, reactionUserIds: entry.room.reactionUserIds } });
        broadcastLiveRooms();
        return;
      }

      if (event.type === 'live:comment') {
        const entry = liveRooms.get(event.payload?.roomId);
        const text = typeof event.payload?.text === 'string' ? event.payload.text.trim() : '';
        if (!entry || !text || text.length > 240) return;
        const author = data.users.find((user) => user.id === authedUserId);
        if (!author) return;
        const comment = { id: crypto.randomUUID(), userId: authedUserId, userName: author.name, text, createdAt: Date.now() };
        entry.room.feedComments.push(comment);
        entry.room.feedComments = entry.room.feedComments.slice(-100);
        const outgoing: WsServerEvent = { type: 'live:comment', payload: { roomId: entry.room.id, comment } };
        broadcast(outgoing);
        broadcastLiveRooms();
        return;
      }

      if (event.type === 'call:signal') {
        const payload = event.payload;
        if (!payload || typeof payload.callId !== 'string' || payload.callId.length > 100 ||
            typeof payload.conversationId !== 'string' || typeof payload.targetUserId !== 'string' ||
            (payload.kind !== 'description' && payload.kind !== 'candidate')) return;
        if (payload.kind === 'description' &&
            (!payload.description || (payload.description.type !== 'offer' && payload.description.type !== 'answer') ||
             typeof payload.description.sdp !== 'string' || payload.description.sdp.length > 100_000)) return;
        if (payload.kind === 'candidate' &&
            (!payload.candidate || typeof payload.candidate.candidate !== 'string' ||
             payload.candidate.candidate.length > 5_000)) return;

        const conv = data.conversations.find((item) => item.id === payload.conversationId);
        const recipient = data.users.find((item) => item.id === payload.targetUserId);
        const sender = data.users.find((item) => item.id === authedUserId);
        const peerId = conv?.participantIds.find((id) => id !== authedUserId);
        const blocked = (sender?.blockedUserIds ?? []).includes(payload.targetUserId) ||
          (recipient?.blockedUserIds ?? []).includes(authedUserId);
        if (!conv || conv.type !== 'direct' || !sender || !recipient || sender.isSuspended ||
            !conv.participantIds.includes(authedUserId) || peerId !== payload.targetUserId ||
            !areContacts(authedUserId, payload.targetUserId) || blocked) return;

        sendToUser(payload.targetUserId, {
          type: 'call:signal',
          payload: {
            callId: payload.callId,
            conversationId: conv.id,
            fromUserId: authedUserId,
            kind: payload.kind,
            description: payload.description,
            candidate: payload.candidate,
          },
        });
        return;
      }

      if (event.type === 'call:invite' || event.type === 'call:accept' || event.type === 'call:decline' || event.type === 'call:end') {
        const payload = event.payload;
        if (!payload || typeof payload.callId !== 'string' || payload.callId.length > 100 ||
            typeof payload.conversationId !== 'string' || typeof payload.targetUserId !== 'string' ||
            (payload.media !== 'audio' && payload.media !== 'video')) return;
        const conv = data.conversations.find((item) => item.id === payload.conversationId);
        const recipient = data.users.find((item) => item.id === payload.targetUserId);
        const sender = data.users.find((item) => item.id === authedUserId);
        const peerId = conv?.participantIds.find((id) => id !== authedUserId);
        const blocked = (sender?.blockedUserIds ?? []).includes(payload.targetUserId) ||
          (recipient?.blockedUserIds ?? []).includes(authedUserId);
        if (!conv || conv.type !== 'direct' || !sender || !recipient || sender.isSuspended ||
            !conv.participantIds.includes(authedUserId) || peerId !== payload.targetUserId ||
            !areContacts(authedUserId, payload.targetUserId) || blocked) {
          ws.send(JSON.stringify({ type: 'error', payload: { callId:payload.callId, message: 'Calls are only available between accepted contacts.' } } satisfies WsServerEvent));
          return;
        }

        if (event.type === 'call:invite') {
          if (pendingCalls.has(payload.callId)) return;
          const pending = {
            declineKey: crypto.randomBytes(24).toString('hex'),
            timer: setTimeout(() => sendMissedCallAlert(payload.callId), 35_000),
            callerId: authedUserId,
            callerName: sender.name,
            recipientId: payload.targetUserId,
            conversationId: conv.id,
            media: payload.media,
          };
          pendingCalls.set(payload.callId, pending);
        } else if (event.type === 'call:accept' || event.type === 'call:decline') {
          const pending = pendingCalls.get(payload.callId);
          if(!pending||pending.recipientId!==authedUserId||pending.callerId!==payload.targetUserId||pending.conversationId!==conv.id)return;
          clearTimeout(pending.timer);
          pendingCalls.delete(payload.callId);
          dismissRing(authedUserId,payload.callId);
        } else if (event.type === 'call:end') {
          const pending = pendingCalls.get(payload.callId);
          if (pending) {
            if(pending.conversationId!==conv.id)return;
            if (pending.callerId === authedUserId) sendMissedCallAlert(payload.callId);
            else {
              clearTimeout(pending.timer);
              pendingCalls.delete(payload.callId);
            }
          }
        }
        const delivered = sendToUser(payload.targetUserId, {
          type: event.type,
          payload: { callId: payload.callId, conversationId: conv.id, fromUserId: authedUserId, media: payload.media },
        });
        if (event.type === 'call:invite') {
          void dispatchWebPushNotification(store,payload.targetUserId,{
            title: payload.media === 'video'?'Incoming video call':'Incoming voice call',
            body:sender.name+' is calling you',tag:'call:'+payload.callId,
            url:'/#chat='+encodeURIComponent(conv.id),ttl:30
          });
          void sendFcmToUser(store, payload.targetUserId, {
            title: payload.media==='video'?'Incoming video call':'Incoming voice call',
            dataOnly:true,
            body: `${sender.name} is calling you`,
            data: {
              type: 'incoming_call',
              callerName: sender.name.slice(0,70),
              avatar: /^\/(uploads|assets)\//.test(sender.avatarUrl||'') ? (sender.avatarUrl||'').slice(0,480) : '',
              key:pendingCalls.get(payload.callId)!.declineKey,
              callId: payload.callId,
              conversationId: conv.id,
              fromUserId: authedUserId,
              media: payload.media,
            },
            priority: 'high',
            channelId: 'chatter_calls',
          });
        }
        const hasRegisteredPushDevice = store.getFcmTokensForUser(payload.targetUserId).length > 0 ||
          store.getPushSubscriptionsForUser(payload.targetUserId).length > 0;
        if (event.type === 'call:invite' && !delivered && !hasRegisteredPushDevice) {
          ws.send(JSON.stringify({
            type: 'error',
            payload: { callId:payload.callId, message: 'That person is not connected to Chatter right now. Ask them to open Chatter and try again.' },
          } satisfies WsServerEvent));
        }
        return;
      }

      if (event.type === 'message:send') {
        const {
          clientTempId,
          conversationId,
          text,
          imageUrl,
          imageCaption,
          audioUrl,
          replyToId,
        } = event.payload;

        const conv = data.conversations.find((c) => c.id === conversationId);
        const sender = data.users.find((u) => u.id === authedUserId);
        if (
          !conv ||
          !sender ||
          sender.isSuspended ||
          !conv.participantIds.includes(authedUserId) ||
          !conv.participantIds.filter((id) => id !== authedUserId).every((id) => areContacts(authedUserId, id))
        ) {
          ws.send(
            JSON.stringify({
              type: 'error',
              payload: { message: 'Conversation or sender not authorized.' },
            } satisfies WsServerEvent)
          );
          return;
        }

        if (conv.type === 'direct') {
          const peerId = conv.participantIds.find((id) => id !== authedUserId);
          const peer = peerId
            ? data.users.find((u) => u.id === peerId)
            : undefined;
          const isBlocked =
            (sender.blockedUserIds ?? []).includes(peerId ?? '') ||
            (peer?.blockedUserIds ?? []).includes(authedUserId);
          if (isBlocked) {
            ws.send(
              JSON.stringify({
                type: 'error',
                payload: {
                  message:
                    'Messaging is unavailable because one participant has blocked the other.',
                },
              } satisfies WsServerEvent)
            );
            return;
          }
        }

        const validation = validateMessagePayload(text ?? '', imageUrl, audioUrl);
        if (!validation.valid) {
          ws.send(
            JSON.stringify({
              type: 'error',
              payload: { message: validation.error ?? 'Invalid message.' },
            } satisfies WsServerEvent)
          );
          return;
        }

        const now = Date.now();
        const trimmedText = (text ?? '').trim();
        const message: Message = {
          id: `m_${now}_${crypto.randomBytes(3).toString('hex')}`,
          conversationId,
          senderId: authedUserId,
          text: trimmedText,
          imageUrl: imageUrl?.trim() || undefined,
          imageCaption: imageCaption?.trim().slice(0, 240) || undefined,
          audioUrl: audioUrl?.trim() || undefined,
          replyToId: replyToId || undefined,
          createdAt: now,
          reactions: [],
          readBy: [authedUserId],
        };

        data.messages.push(message);
        conv.updatedAt = now;
        sender.lastSeenAt = now;

        const convParticipants = new Set(conv.participantIds);
        const mentionedIds = notifyMentionedUsers({
          text: trimmedText,
          actorId: authedUserId,
          targetType: 'conversation',
          targetId: conv.id,
          previewText: `${sender.name} mentioned you: "${trimmedText}"`,
          allowedUserIds: convParticipants,
        });

        for (const recipientId of conv.participantIds) {
          if (
            recipientId === authedUserId ||
            mentionedIds.has(recipientId) ||
            conv.mutedBy.includes(recipientId)
          ) {
            continue;
          }
          emitNotification({
            recipientId,
            actorId: authedUserId,
            type: 'message',
            targetType: 'conversation',
            targetId: conv.id,
            previewText: trimmedText
              ? `${sender.name}: ${trimmedText}`
              : imageUrl ? `${sender.name} sent a photo` : `${sender.name} sent a voice message`,
          });
        }

        store.persist();

        broadcastToConversation(conv.id, { type: 'message:created', payload: { message, clientTempId } });
        broadcastToConversation(conv.id, { type: 'conversation:updated', payload: { conversation: conv } });
        return;
      }

      if (event.type === 'message:react') {
        const { messageId, emoji, conversationId } = event.payload;
        const msg = data.messages.find((m) => m.id === messageId);
        const conversation = msg ? data.conversations.find((item) => item.id === msg.conversationId) : undefined;
        if (!msg || msg.conversationId !== conversationId ||
            !isConversationParticipant(conversation, authedUserId) ||
            typeof emoji !== 'string' || emoji.trim().length === 0) return;
        const normalizedEmoji = emoji.trim();
        const previousReaction = msg.reactions.find((reaction) => reaction.userId === authedUserId);
        msg.reactions = toggleReaction(msg.reactions, authedUserId, normalizedEmoji);
        if (previousReaction?.emoji !== normalizedEmoji) {
          const actor = data.users.find((user) => user.id === authedUserId);
          emitNotification({
            recipientId: msg.senderId,
            actorId: authedUserId,
            type: 'message_reaction',
            targetType: 'conversation',
            targetId: msg.conversationId,
            previewText: `${actor?.name ?? 'Someone'} reacted ${normalizedEmoji} to your message.`,
          });
        }
        store.persist();
        broadcastToConversation(msg.conversationId, { type: 'message:updated', payload: { message: msg } });
        return;
      }

      if (event.type === 'conversation:read') {
        const { conversationId } = event.payload;
        const conversation = data.conversations.find((item) => item.id === conversationId);
        if (!isConversationParticipant(conversation, authedUserId)) return;
        const updatedIds: string[] = [];
        for (const msg of data.messages) {
          if (
            msg.conversationId === conversationId &&
            msg.senderId !== authedUserId &&
            !msg.readBy.includes(authedUserId)
          ) {
            msg.readBy.push(authedUserId);
            updatedIds.push(msg.id);
          }
        }
        if (updatedIds.length > 0) {
          store.persist();
          broadcastToConversation(conversationId, {
            type: 'conversation:read',
            payload: { conversationId, userId: authedUserId, messageIds: updatedIds },
          });
        }
        return;
      }

      if (event.type === 'typing:start' || event.type === 'typing:stop') {
        const { conversationId } = event.payload;
        const conversation = data.conversations.find((item) => item.id === conversationId);
        if (!isConversationParticipant(conversation, authedUserId)) return;
        broadcastToConversation(conversationId, {
          type: 'typing:update',
          payload: { conversationId, userId: authedUserId, isTyping: event.type === 'typing:start' },
        }, ws);
      }
    });

    ws.on('close', () => {
      dropVoice(ws);
      clearTimeout(authTimeout);
      const userId = socketToUser.get(ws);
      socketToUser.delete(ws);
      if (userId) {
        for (const [roomId, entry] of liveRooms.entries()) {
          if (entry.room.hostId === userId) {
            liveRooms.delete(roomId);
            for (const participantId of entry.participants) sendToUser(participantId, { type: 'live:ended', payload: { roomId } });
            broadcastLiveRooms();
          } else if (entry.participants.delete(userId)) {
            entry.room.viewerIds = entry.room.viewerIds.filter((id) => id !== userId);
            sendToUser(entry.room.hostId, { type: 'live:peer-left', payload: { roomId, userId } });
            broadcastLiveRooms();
          }
        }
        const user = store.getSnapshot().users.find((u) => u.id === userId);
        if (user) {
          user.lastSeenAt = Date.now();
        }
        broadcastPresence();
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/.well-known',
      express.static(path.join(distDir, '.well-known'), { dotfiles: 'allow' })
    );
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/vite-hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Chatter server listening on http://0.0.0.0:${PORT}`);
  });

  if (meteredConfigured && !directRelay) {
    void refreshTurnIceServers().catch((error) => {
      console.error('Unable to initialize Metered TURN servers:', error instanceof Error ? error.message : 'Unknown error');
    });
    const turnRefreshTimer = setInterval(() => {
      if (!turnIceServers || turnIceServersExpiresAt - Date.now() < 24 * 60 * 60_000) {
        void refreshTurnIceServers().catch((error) => {
          console.error('Unable to refresh Metered TURN servers:', error instanceof Error ? error.message : 'Unknown error');
        });
      }
    }, 10 * 60_000);
    turnRefreshTimer.unref();
  }

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Chatter gracefully...`);
    for (const client of wss.clients) {
      client.close(1001, 'Server shutting down');
    }
    wss.close();
    server.close(() => {
      void store.close().catch((error) => {
        console.error('Error while flushing Chatter storage during shutdown:', error);
      }).finally(() => process.exit(0));
    });
    setTimeout(() => {
      void store.close().finally(() => process.exit(0));
    }, 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
