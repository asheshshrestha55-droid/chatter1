import {initArcade} from './arcade.ts';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSeedData,
  type MessengerStoreData,
  type StoredUserRecord,
} from './seedData.ts';
import type {
  AuditLogEntry,
  Conversation,
  FeedPost,
  FriendRequest,
  Message,
  ModerationReport,
  NotificationItem,
  LudoRoom,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'messenger-store.json');
const SQLITE_DB_PATH = path.join(DATA_DIR, 'chatter.db');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export interface StoredFcmToken {
  token: string;
  userId: string;
  platform: 'android'|'android-calls';
  createdAt: number;
  updatedAt: number;
}

export interface StoredPushSubscription {
  endpoint: string;
  userId: string;
  p256dh: string;
  auth: string;
  createdAt: number;
}

function normalizeUserRecord(u: StoredUserRecord, idx: number): StoredUserRecord {
  const next = { ...u };
  if (!next.email) next.email = `${next.username}@chatter.app`;
  if (!next.appRole) next.appRole = idx === 0 ? 'admin' : 'member';
  if (typeof next.isSuspended !== 'boolean') next.isSuspended = false;
  if (typeof next.tokenVersion !== 'number') next.tokenVersion = 1;
  if (typeof next.emailVerified !== 'boolean') next.emailVerified = !next.passwordHash;
  if (!Array.isArray(next.blockedUserIds)) next.blockedUserIds = [];
  return next;
}

const BUNDLED_DEMO_USER_IDS = new Set([
  'u_maya',
  'u_marcus',
  'u_elena',
  'u_devon',
  'u_soren',
]);

function removeBundledDemoRecords(data: MessengerStoreData): MessengerStoreData {
  const removedUserIds = new Set(
    data.users.filter((user) => BUNDLED_DEMO_USER_IDS.has(user.id)).map((user) => user.id)
  );
  if (removedUserIds.size === 0) return data;

  const conversations = data.conversations
    .map((conversation) => ({
      ...conversation,
      participantIds: conversation.participantIds.filter((id) => !removedUserIds.has(id)),
      mutedBy: conversation.mutedBy.filter((id) => !removedUserIds.has(id)),
    }))
    .filter((conversation) => conversation.participantIds.length >= 2);
  const conversationIds = new Set(conversations.map((conversation) => conversation.id));
  return {
    ...data,
    users: data.users.filter((user) => !removedUserIds.has(user.id)),
    conversations,
    messages: data.messages.filter(
      (message) => conversationIds.has(message.conversationId) && !removedUserIds.has(message.senderId)
    ),
    feedPosts: data.feedPosts.filter((post) => !removedUserIds.has(post.authorId)),
    stories: (data.stories ?? []).filter((story) => !removedUserIds.has(story.authorId)),
    notifications: data.notifications.filter(
      (item) => !removedUserIds.has(item.recipientId) && !removedUserIds.has(item.actorId)
    ),
    reports: data.reports.filter(
      (item) => !removedUserIds.has(item.reporterId) && !removedUserIds.has(item.targetOwnerId ?? '')
    ),
    auditLogs: data.auditLogs.filter((item) => !removedUserIds.has(item.actorId)),
  };
}

import { Pool } from 'pg';

export class MessengerStore {
  private pool: Pool;
  private data: MessengerStoreData;
  private pendingWrite: Promise<void> = Promise.resolve();
  private lastWriteError: unknown = null;
  private closePromise: Promise<void> | null = null;
  private pushSubscriptions = new Map<string, StoredPushSubscription>();
  private fcmTokens = new Map<string, StoredFcmToken>();

  private constructor(
    pool: Pool,
    data: MessengerStoreData,
    pushSubscriptions: StoredPushSubscription[],
    fcmTokens: StoredFcmToken[]
  ) {
    this.pool = pool;
    this.data = data;
    this.pushSubscriptions = new Map(pushSubscriptions.map((item) => [item.endpoint, item]));
    this.fcmTokens = new Map(fcmTokens.map((item) => [item.token, item]));
  }

  private enqueueWrite(label: string, write: () => Promise<unknown>): void {
    this.pendingWrite = this.pendingWrite.then(async () => {
      await write();
      this.lastWriteError = null;
    }).catch((error: unknown) => {
      this.lastWriteError = error;
      console.error(`Failed to persist Chatter ${label} to Neon:`, error);
    });
  }

  public static async create(): Promise<MessengerStore> {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error('DATABASE_URL is required. Set your PostgreSQL connection string in .env.local or in the hosting environment.');
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chatter_remembered_devices (
          digest TEXT PRIMARY KEY, user_id TEXT NOT NULL, version INTEGER NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL
        )
      `);
      await pool.query("CREATE TABLE IF NOT EXISTS chatter_profile_photos (photo_id UUID PRIMARY KEY, owner_id TEXT NOT NULL, jpeg BYTEA NOT NULL)");
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chatter_state (
          id SMALLINT PRIMARY KEY CHECK (id = 1),
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chatter_push_subscriptions (
          endpoint TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          created_at BIGINT NOT NULL
        )
      `);
      await pool.query('CREATE INDEX IF NOT EXISTS idx_chatter_push_user ON chatter_push_subscriptions (user_id)');
      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_fcm_tokens (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'android', created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL)`);
      await pool.query('CREATE INDEX IF NOT EXISTS idx_chatter_fcm_user ON chatter_fcm_tokens (user_id)');
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chatter_ludo_rooms (
          room_id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL UNIQUE,
          data JSONB NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      await pool.query('CREATE INDEX IF NOT EXISTS idx_chatter_ludo_rooms_updated ON chatter_ludo_rooms (updated_at)');

      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_game_results (
        event_id TEXT PRIMARY KEY, player TEXT NOT NULL,
        game TEXT NOT NULL CHECK (game IN ('ludo','rush','lake')),
        score INTEGER NOT NULL CHECK (score > 0),
        played_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS chatter_game_time ON chatter_game_results (played_at,game,player)');
      const result = await pool.query<{ data: MessengerStoreData }>(
        'SELECT data FROM chatter_state WHERE id = 1'
      );
      let data: MessengerStoreData;
      if (result.rows[0]?.data) {
        data = { ...result.rows[0].data, stories: Array.isArray(result.rows[0].data.stories) ? result.rows[0].data.stories : [] };
      } else {
        data = createSeedData();
        // Preserve a legacy JSON snapshot if one exists on this server.
        if (fs.existsSync(LEGACY_JSON_PATH)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf-8')) as Partial<MessengerStoreData>;
            if (Array.isArray(parsed.users) && Array.isArray(parsed.conversations) && Array.isArray(parsed.messages)) {
              data = {
                users: parsed.users.map((u, idx) => normalizeUserRecord(u, idx)),
                conversations: parsed.conversations,
                messages: parsed.messages,
                feedPosts: Array.isArray(parsed.feedPosts) ? parsed.feedPosts : [],
                stories: Array.isArray(parsed.stories) ? parsed.stories : [],
                notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
                reports: Array.isArray(parsed.reports) ? parsed.reports : [],
                auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
                friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
                adminPasscodeHash: parsed.adminPasscodeHash,
              };
            }
          } catch {
            console.warn('Could not import legacy JSON data; starting with an empty Chatter database.');
          }
        }
      }

      const subscriptionsResult = await pool.query<{
        endpoint: string; user_id: string; p256dh: string; auth: string; created_at: string;
      }>(
        'SELECT endpoint, user_id, p256dh, auth, created_at FROM chatter_push_subscriptions'
      );
      const subscriptions = subscriptionsResult.rows.map((row) => ({
        endpoint: row.endpoint,
        userId: row.user_id,
        p256dh: row.p256dh,
        auth: row.auth,
        createdAt: Number(row.created_at),
      }));
      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_health (
        bucket timestamptz NOT NULL, metric text NOT NULL, hits bigint NOT NULL,
        PRIMARY KEY(bucket,metric))`);
      await pool.query("DELETE FROM chatter_health WHERE bucket < now() - interval '30 days'");
      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_slots (
        player text PRIMARY KEY, delta bigint NOT NULL DEFAULT 0, revision bigint NOT NULL DEFAULT 0,
        last_id text, last_spin jsonb)`);
      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_slot_history (
        player text NOT NULL, revision bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        kind text NOT NULL, amount bigint NOT NULL, balance bigint NOT NULL,
        actor text, note text, spin jsonb, PRIMARY KEY(player,revision))`);
      await pool.query(`CREATE TABLE IF NOT EXISTS chatter_slots_admin (
        singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), email text NOT NULL, password_hash text NOT NULL,
        session_digest text, expires_at timestamptz)`);
      await pool.query(`ALTER TABLE chatter_slots_admin
        ADD COLUMN IF NOT EXISTS otp_secret text, ADD COLUMN IF NOT EXISTS pending_otp text,
        ADD COLUMN IF NOT EXISTS pending_until timestamptz, ADD COLUMN IF NOT EXISTS recovery_hash text,
        ADD COLUMN IF NOT EXISTS last_otp bigint`);
      await initArcade(pool);
      const fcmResult = await pool.query<{ token: string; user_id: string; platform: string; created_at: string; updated_at: string }>('SELECT token, user_id, platform, created_at, updated_at FROM chatter_fcm_tokens');
      const fcmTokens: StoredFcmToken[] = fcmResult.rows.map((row) => ({ token: row.token, userId: row.user_id, platform: row.platform==='android-calls'?'android-calls':'android', createdAt: Number(row.created_at), updatedAt: Number(row.updated_at) }));
      const cleaned = removeBundledDemoRecords(data);
      const store = new MessengerStore(pool, cleaned, subscriptions, fcmTokens);
      if (!result.rows[0]?.data || cleaned !== data) {
        store.persist();
        await store.flush();
      }
      return store;
    } catch (error) {
      await pool.end().catch(() => undefined);
      throw error;
    }
  }

  public async recordGame(game:string,player:string,score:number,event:string) {
    await this.pool.query(
      'INSERT INTO chatter_game_results(event_id,game,player,score) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [event,game,player,score]);
  }

  public recordHealth(metric:string, count=1) {
    if (count <= 0) return;
    void this.pool.query(`INSERT INTO chatter_health(bucket,metric,hits)
      VALUES(date_trunc('hour',now()),$1,$2)
      ON CONFLICT(bucket,metric) DO UPDATE SET hits=chatter_health.hits+EXCLUDED.hits`,
      [metric,count]).catch(()=>{});
  }

  public async healthSummary():Promise<Record<string,number>> {
    const result=await this.pool.query(`SELECT metric,sum(hits) AS hits FROM chatter_health
      WHERE bucket >= date_trunc('hour',now()) - interval '23 hours' GROUP BY metric`);
    return Object.fromEntries(result.rows.map(row=>[row.metric,Number(row.hits)]));
  }

  public async spinWallet(player:string,earned:number,request?:{id:string;revision:number;bet:number;grid:number[][];win:number}) {
    if(request){
      await this.pool.query('INSERT INTO chatter_slots(player) VALUES($1) ON CONFLICT DO NOTHING',[player]);
      // Compare the wallet revision and debit the full stake in the same statement.
      const update=await this.pool.query(
        `WITH changed AS (UPDATE chatter_slots SET delta=delta+$2::bigint, revision=revision+1, last_id=$3,last_spin=$4
         WHERE player=$1 AND revision=$5 AND delta+$6::bigint >= $7 AND last_id IS DISTINCT FROM $3
         RETURNING player,delta,revision,last_spin)
         INSERT INTO chatter_slot_history(player,revision,kind,amount,balance,spin)
         SELECT player,revision,'spin',$2::bigint,delta+$6::bigint,last_spin FROM changed
         RETURNING balance-$6::bigint AS delta,revision,spin AS last_spin`,
        [player,request.win-request.bet,request.id,JSON.stringify(request),request.revision,earned,request.bet]);
      const row=update.rows[0];
      if(row)return {balance:earned+Number(row.delta),revision:Number(row.revision),spin:row.last_spin};
    }
    const row=(await this.pool.query('SELECT delta,revision,last_id,last_spin FROM chatter_slots WHERE player=$1',[player])).rows[0];
    return {balance:earned+Number(row?.delta??0),revision:Number(row?.revision??0),spin:request&&row?.last_id===request.id?row.last_spin:null};
  }

  public arcadePool(){return this.pool;}
  public async slotsAccount(){
    return (await this.pool.query<{email:string;password_hash:string}>('SELECT email,password_hash FROM chatter_slots_admin WHERE singleton')).rows[0];
  }
  public async createSlotsAccount(email:string,hash:string){
    return (await this.pool.query('INSERT INTO chatter_slots_admin(email,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING singleton',[email,hash])).rows.length===1;
  }
  public async startSlotsSession(digest:string){
    await this.pool.query("UPDATE chatter_slots_admin SET session_digest=$1,expires_at=now()+interval '8 hours' WHERE singleton",[digest]);
  }
  public async slotsSession(digest:string){
    return (await this.pool.query('SELECT 1 FROM chatter_slots_admin WHERE session_digest=$1 AND expires_at>now()',[digest])).rows.length===1;
  }
  public async endSlotsSession(digest:string){
    await this.pool.query('UPDATE chatter_slots_admin SET session_digest=NULL,expires_at=NULL WHERE session_digest=$1',[digest]);
  }

  public async adjustSlots(player:string,earned:number,revision:number,amount:number,actor:string,note:string){
    await this.pool.query('INSERT INTO chatter_slots(player) VALUES($1) ON CONFLICT DO NOTHING',[player]);
    const result=await this.pool.query(`WITH changed AS (
      UPDATE chatter_slots SET delta=delta+$2::bigint, revision=revision+1
      WHERE player=$1 AND revision=$3 AND delta+$4::bigint+$2::bigint BETWEEN 0 AND 9007199254740991
      RETURNING player,revision,delta)
      INSERT INTO chatter_slot_history(player,revision,kind,amount,balance,actor,note)
      SELECT player,revision,CASE WHEN $2::bigint>0 THEN 'credit' ELSE 'redeem' END,$2::bigint,delta+$4::bigint,$5,$6
      FROM changed RETURNING revision`,[player,amount,revision,earned,actor,note]);
    return result.rows.length===1;
  }

  public async slotRecords(player:string,before:number,spins:boolean){
    const result=await this.pool.query(`SELECT revision::float8,created_at,kind,amount::float8,balance::float8,actor,note,spin
      FROM chatter_slot_history WHERE player=$1 AND revision<$2 AND (NOT $3::boolean OR kind='spin')
      ORDER BY revision DESC LIMIT 51`,[player,before,spins]);
    return {records:result.rows.slice(0,50),more:result.rows.length>50};
  }

  public async gameStandings() {
    // Rank each finished week independently. Re-reading a board never pays twice.
    const result=await this.pool.query<{game:string;player:string;week:string;score:number}>(`
      WITH results AS (
        SELECT game,player,score,played_at,
          date_trunc('week',played_at AT TIME ZONE 'UTC') AS season
        FROM chatter_game_results
      ), best AS (
        SELECT game,player,season,
          CASE WHEN game='ludo' THEN count(*)::integer ELSE max(score) END AS value,
          CASE WHEN game='ludo' THEN max(played_at)
               ELSE (array_agg(played_at ORDER BY score DESC,played_at))[1] END AS reached
        FROM results GROUP BY game,player,season
      )
      SELECT game,player,to_char(season,'YYYY-MM-DD') AS week,value AS score
      FROM best ORDER BY season DESC,game,value DESC,reached,player
    `);
    return result.rows;
  }

  public async loadLudoRooms(): Promise<LudoRoom[]> {
    const result = await this.pool.query<{ data: LudoRoom }>(
      'SELECT data FROM chatter_ludo_rooms ORDER BY updated_at DESC LIMIT 100'
    );
    return result.rows.map((row) => row.data);
  }

  public saveLudoRoom(room: LudoRoom): void {
    this.enqueueWrite('Ludo room', () => this.pool.query(
      `INSERT INTO chatter_ludo_rooms (room_id, room_code, data, updated_at)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (room_id) DO UPDATE SET room_code = EXCLUDED.room_code,
         data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [room.id, room.code, JSON.stringify(room), room.updatedAt]
    ));
  }

  public deleteLudoRoom(roomId: string): void {
    this.enqueueWrite('Ludo room removal', () =>
      this.pool.query('DELETE FROM chatter_ludo_rooms WHERE room_id = $1', [roomId])
    );
  }

  public getSnapshot(): MessengerStoreData {
    return this.data;
  }

  public async rememberDevice(digest: string, user: StoredUserRecord, seconds: number) {
    await this.pool.query('DELETE FROM chatter_remembered_devices WHERE expires_at <= NOW() OR (user_id = $1 AND version <> $2)', [user.id, user.tokenVersion]);
    await this.pool.query(
      "INSERT INTO chatter_remembered_devices VALUES ($1,$2,$3,NOW()+make_interval(secs => $4))",
      [digest, user.id, user.tokenVersion, seconds]
    );
  }

  public async restoreDevice(digest: string, seconds: number) {
    const row = (await this.pool.query(
      "UPDATE chatter_remembered_devices SET expires_at=NOW()+make_interval(secs => $2) WHERE digest=$1 AND expires_at>NOW() RETURNING user_id, version",
      [digest, seconds]
    )).rows[0];
    if (!row) return;
    const user = this.data.users.find(u => u.id === row.user_id);
    if (user && user.emailVerified && !user.isSuspended && user.tokenVersion === row.version) return user;
    await this.forgetDevice(digest);
  }

  public async forgetDevice(digest: string) {
    await this.pool.query('DELETE FROM chatter_remembered_devices WHERE digest=$1', [digest]);
  }

  public async readPhoto(id: string): Promise<Buffer | undefined> {
    const result = await this.pool.query('SELECT jpeg FROM chatter_profile_photos WHERE photo_id = $1', [id]);
    return result.rows[0]?.jpeg;
  }

  public async savePhoto(user: StoredUserRecord, id: string, jpeg: Buffer | null) {
    if (jpeg) await this.pool.query(
      'INSERT INTO chatter_profile_photos (photo_id, owner_id, jpeg) VALUES ($1,$2,$3)',
      [id, user.id, jpeg]
    );
    const previous = user.avatarUrl;
    const next = jpeg ? '/api/profile-photos/' + id : '';
    user.avatarUrl = next;
    try {
      this.persist();
      await this.flush();
    } catch (error) {
      if (user.avatarUrl === next) user.avatarUrl = previous;
      throw error;
    }
    const old = previous?.match(/^\/api\/profile-photos\/([a-f0-9-]{36})$/);
    if (old) await this.pool.query(
      'DELETE FROM chatter_profile_photos WHERE owner_id = $1 AND photo_id = $2', [user.id, old[1]]
    ).catch(() => console.warn('Old profile photo cleanup deferred'));
  }

  public persist(): void {
    const snapshot = JSON.parse(JSON.stringify(this.data)) as MessengerStoreData;
    this.enqueueWrite('state snapshot', () => this.pool.query(
      `INSERT INTO chatter_state (id, data, updated_at)
       VALUES (1, $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [JSON.stringify(snapshot)]
    ));
  }

  public async flush(): Promise<void> {
    await this.pendingWrite;
    if (this.lastWriteError) {
      throw this.lastWriteError;
    }
  }

  // These methods intentionally remain synchronous. PostgreSQL writes are queued
  // in the background so existing HTTP routes and WebSocket flows keep their API.
  public upsertPushSubscription(sub: StoredPushSubscription): void {
    this.pushSubscriptions.set(sub.endpoint, { ...sub });
    this.enqueueWrite('push subscription', () => this.pool.query(
      `INSERT INTO chatter_push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         created_at = EXCLUDED.created_at`,
      [sub.endpoint, sub.userId, sub.p256dh, sub.auth, sub.createdAt]
    ));
  }

  public removePushSubscription(endpoint: string, userId?: string): void {
    const existing = this.pushSubscriptions.get(endpoint);
    if (!existing || (userId && existing.userId !== userId)) return;
    this.pushSubscriptions.delete(endpoint);
    this.enqueueWrite('push subscription removal', () => userId
      ? this.pool.query(
          'DELETE FROM chatter_push_subscriptions WHERE endpoint = $1 AND user_id = $2',
          [endpoint, userId]
        )
      : this.pool.query(
          'DELETE FROM chatter_push_subscriptions WHERE endpoint = $1',
          [endpoint]
        )
    );
  }

  public upsertFcmToken(entry: StoredFcmToken): void {
    this.fcmTokens.set(entry.token, { ...entry });
    this.enqueueWrite('FCM token', () => this.pool.query(
      `INSERT INTO chatter_fcm_tokens (token, user_id, platform, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = EXCLUDED.updated_at`,
      [entry.token, entry.userId, entry.platform, entry.createdAt, entry.updatedAt]
    ));
  }

  public removeFcmToken(token: string, userId?: string): void {
    const existing = this.fcmTokens.get(token);
    if (!existing || (userId && existing.userId !== userId)) return;
    this.fcmTokens.delete(token);
    this.enqueueWrite('FCM token removal', () => userId
      ? this.pool.query('DELETE FROM chatter_fcm_tokens WHERE token = $1 AND user_id = $2', [token, userId])
      : this.pool.query('DELETE FROM chatter_fcm_tokens WHERE token = $1', [token]));
  }

  public getFcmTokensForUser(userId: string): StoredFcmToken[] {
    return Array.from(this.fcmTokens.values()).filter((item) => item.userId === userId).map((item) => ({ ...item }));
  }

  public getPushSubscriptionsForUser(userId: string): StoredPushSubscription[] {
    return Array.from(this.pushSubscriptions.values())
      .filter((subscription) => subscription.userId === userId)
      .map((subscription) => ({ ...subscription }));
  }

  public countPushSubscriptions(): number {
    return this.pushSubscriptions.size;
  }

  public close(): Promise<void> {
    if (!this.closePromise) {
      this.closePromise = (async () => {
        try {
          await this.flush();
        } finally {
          await this.pool.end();
        }
      })();
    }
    return this.closePromise;
  }
}
