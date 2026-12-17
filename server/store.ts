import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'messenger-store.json');
const SQLITE_DB_PATH = path.join(DATA_DIR, 'chatter.db');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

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
    notifications: data.notifications.filter(
      (item) => !removedUserIds.has(item.recipientId) && !removedUserIds.has(item.actorId)
    ),
    reports: data.reports.filter(
      (item) => !removedUserIds.has(item.reporterId) && !removedUserIds.has(item.targetOwnerId ?? '')
    ),
    auditLogs: data.auditLogs.filter((item) => !removedUserIds.has(item.actorId)),
  };
}

export class MessengerStore {
  private db: DatabaseSync;
  private data: MessengerStoreData;

  constructor(dbPath = SQLITE_DB_PATH) {
    const resolvedDbPath = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    this.db = new DatabaseSync(resolvedDbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages (conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS feed_posts (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications (recipient_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions (user_id);
    `);

    this.data = this.loadInitialData(dbPath === SQLITE_DB_PATH);
    const cleaned = removeBundledDemoRecords(this.data);
    if (cleaned !== this.data) {
      this.data = cleaned;
      this.writeSnapshotToDb(this.data);
      const placeholders = Array.from(BUNDLED_DEMO_USER_IDS, () => '?').join(', ');
      this.db.prepare(`DELETE FROM push_subscriptions WHERE user_id IN (${placeholders})`)
        .run(...Array.from(BUNDLED_DEMO_USER_IDS));
      this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
        .run('legacyMigrationComplete', '1');
    }
  }

  private loadInitialData(allowLegacyMigration: boolean): MessengerStoreData {
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM users')
      .get() as { count: number };

    if (countRow && countRow.count > 0) {
      return this.readSnapshotFromDb();
    }

    const migrationMarker = this.db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get('legacyMigrationComplete') as { value: string } | undefined;

    if (allowLegacyMigration && !migrationMarker && fs.existsSync(LEGACY_JSON_PATH)) {
      try {
        const raw = fs.readFileSync(LEGACY_JSON_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<MessengerStoreData>;
        if (
          Array.isArray(parsed.users) &&
          Array.isArray(parsed.conversations) &&
          Array.isArray(parsed.messages)
        ) {
          const migrated: MessengerStoreData = {
            users: parsed.users.map((u, idx) => normalizeUserRecord(u, idx)),
            conversations: parsed.conversations,
            messages: parsed.messages,
            feedPosts: Array.isArray(parsed.feedPosts) ? parsed.feedPosts : [],
            notifications: Array.isArray(parsed.notifications)
              ? parsed.notifications
              : [],
            reports: Array.isArray(parsed.reports) ? parsed.reports : [],
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
            friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
            adminPasscodeHash: parsed.adminPasscodeHash,
          };
          this.writeSnapshotToDb(migrated);
          return migrated;
        }
      } catch {
        // Fall through to seed data if legacy JSON is corrupted
      }
    }

    const seed = createSeedData();
    this.writeSnapshotToDb(seed);
    return seed;
  }

  private readSnapshotFromDb(): MessengerStoreData {
    const userRows = this.db
      .prepare('SELECT json FROM users ORDER BY sort_order ASC')
      .all() as { json: string }[];
    const convRows = this.db
      .prepare('SELECT json FROM conversations ORDER BY updated_at DESC')
      .all() as { json: string }[];
    const msgRows = this.db
      .prepare('SELECT json FROM messages ORDER BY created_at ASC')
      .all() as { json: string }[];
    const postRows = this.db
      .prepare('SELECT json FROM feed_posts ORDER BY created_at DESC')
      .all() as { json: string }[];
    const notifRows = this.db
      .prepare('SELECT json FROM notifications ORDER BY created_at DESC')
      .all() as { json: string }[];
    const reportRows = this.db
      .prepare('SELECT json FROM reports ORDER BY created_at DESC')
      .all() as { json: string }[];
    const auditRows = this.db
      .prepare('SELECT json FROM audit_logs ORDER BY created_at DESC')
      .all() as { json: string }[];
    const adminRow = this.db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get('adminPasscodeHash') as { value: string } | undefined;

    return {
      users: userRows.map((r, idx) =>
        normalizeUserRecord(JSON.parse(r.json) as StoredUserRecord, idx)
      ),
      conversations: convRows.map((r) => JSON.parse(r.json) as Conversation),
      messages: msgRows.map((r) => JSON.parse(r.json) as Message),
      feedPosts: postRows.map((r) => JSON.parse(r.json) as FeedPost),
      notifications: notifRows.map((r) => JSON.parse(r.json) as NotificationItem),
      reports: reportRows.map((r) => JSON.parse(r.json) as ModerationReport),
      auditLogs: auditRows.map((r) => JSON.parse(r.json) as AuditLogEntry),
      friendRequests: (() => {
        const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get('friendRequests') as { value: string } | undefined;
        try { return row ? JSON.parse(row.value) as FriendRequest[] : []; } catch { return []; }
      })(),
      adminPasscodeHash: adminRow?.value || undefined,
    };
  }

  private writeSnapshotToDb(snapshot: MessengerStoreData): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(`
        DELETE FROM users;
        DELETE FROM conversations;
        DELETE FROM messages;
        DELETE FROM feed_posts;
        DELETE FROM notifications;
        DELETE FROM reports;
        DELETE FROM audit_logs;
      `);

      const insertUser = this.db.prepare(
        'INSERT INTO users (id, sort_order, json) VALUES (?, ?, ?)'
      );
      snapshot.users.forEach((user, idx) => {
        insertUser.run(user.id, idx, JSON.stringify(user));
      });

      const insertConv = this.db.prepare(
        'INSERT INTO conversations (id, updated_at, json) VALUES (?, ?, ?)'
      );
      for (const conv of snapshot.conversations) {
        insertConv.run(conv.id, conv.updatedAt, JSON.stringify(conv));
      }

      const insertMsg = this.db.prepare(
        'INSERT INTO messages (id, conversation_id, created_at, json) VALUES (?, ?, ?, ?)'
      );
      for (const msg of snapshot.messages) {
        insertMsg.run(msg.id, msg.conversationId, msg.createdAt, JSON.stringify(msg));
      }

      const insertPost = this.db.prepare(
        'INSERT INTO feed_posts (id, created_at, json) VALUES (?, ?, ?)'
      );
      for (const post of snapshot.feedPosts) {
        insertPost.run(post.id, post.createdAt, JSON.stringify(post));
      }

      const insertNotif = this.db.prepare(
        'INSERT INTO notifications (id, recipient_id, created_at, json) VALUES (?, ?, ?, ?)'
      );
      for (const notif of snapshot.notifications) {
        insertNotif.run(
          notif.id,
          notif.recipientId,
          notif.createdAt,
          JSON.stringify(notif)
        );
      }

      const insertReport = this.db.prepare(
        'INSERT INTO reports (id, status, created_at, json) VALUES (?, ?, ?, ?)'
      );
      for (const report of snapshot.reports) {
        insertReport.run(
          report.id,
          report.status,
          report.createdAt,
          JSON.stringify(report)
        );
      }

      const insertAudit = this.db.prepare(
        'INSERT INTO audit_logs (id, created_at, json) VALUES (?, ?, ?)'
      );
      for (const entry of snapshot.auditLogs) {
        insertAudit.run(entry.id, entry.createdAt, JSON.stringify(entry));
      }

      this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run('friendRequests', JSON.stringify(snapshot.friendRequests ?? []));

      if (snapshot.adminPasscodeHash) {
        this.db
          .prepare(
            'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
          )
          .run('adminPasscodeHash', snapshot.adminPasscodeHash);
      } else {
        this.db.prepare('DELETE FROM meta WHERE key = ?').run('adminPasscodeHash');
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getSnapshot(): MessengerStoreData {
    return this.data;
  }

  public persist(): void {
    this.writeSnapshotToDb(this.data);
  }

  public upsertPushSubscription(sub: StoredPushSubscription): void {
    this.db
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           created_at = excluded.created_at`
      )
      .run(sub.endpoint, sub.userId, sub.p256dh, sub.auth, sub.createdAt);
  }

  public removePushSubscription(endpoint: string, userId?: string): void {
    if (userId) {
      this.db
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
        .run(endpoint, userId);
    } else {
      this.db
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
        .run(endpoint);
    }
  }

  public getPushSubscriptionsForUser(userId: string): StoredPushSubscription[] {
    const rows = this.db
      .prepare(
        'SELECT endpoint, user_id, p256dh, auth, created_at FROM push_subscriptions WHERE user_id = ?'
      )
      .all(userId) as {
      endpoint: string;
      user_id: string;
      p256dh: string;
      auth: string;
      created_at: number;
    }[];
    return rows.map((r) => ({
      endpoint: r.endpoint,
      userId: r.user_id,
      p256dh: r.p256dh,
      auth: r.auth,
      createdAt: r.created_at,
    }));
  }

  public countPushSubscriptions(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM push_subscriptions')
      .get() as { count: number };
    return row?.count ?? 0;
  }

  public close(): void {
    try {
      this.db.close();
    } catch {
      // Ignore already-closed DB during shutdown
    }
  }
}
