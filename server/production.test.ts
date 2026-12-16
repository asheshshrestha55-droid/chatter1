import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { sanitizeUploadFilename } from './objectStorage.ts';
import { validatePushSubscriptionInput } from './push.ts';
import { MessengerStore } from './store.ts';

test('MessengerStore persists seed state, mutations, and push subscriptions to SQLite WAL', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatter-db-test-'));
  const dbPath = path.join(tmpDir, 'test-chatter.db');

  try {
    const store1 = new MessengerStore(dbPath);
    const snap1 = store1.getSnapshot();
    assert.ok(snap1.users.length >= 4);

    snap1.users[0].statusText = 'Production SQLite WAL active';
    store1.persist();

    store1.upsertPushSubscription({
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-123',
      userId: snap1.users[0].id,
      p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8',
      auth: 'tBHItJI5svbpez7KI4CCXg',
      createdAt: Date.now(),
    });
    assert.equal(store1.countPushSubscriptions(), 1);
    store1.close();

    // Reopen fresh instance from disk to verify durable persistence
    const store2 = new MessengerStore(dbPath);
    const snap2 = store2.getSnapshot();
    assert.equal(snap2.users[0].statusText, 'Production SQLite WAL active');
    const subs = store2.getPushSubscriptionsForUser(snap2.users[0].id);
    assert.equal(subs.length, 1);
    assert.equal(
      subs[0].endpoint,
      'https://fcm.googleapis.com/fcm/send/test-endpoint-123'
    );
    store2.removePushSubscription(subs[0].endpoint, snap2.users[0].id);
    assert.equal(store2.countPushSubscriptions(), 0);
    store2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validatePushSubscriptionInput enforces HTTPS endpoints and encryption key lengths', () => {
  const badHttp = validatePushSubscriptionInput({
    endpoint: 'http://evil.example.com/push',
    keys: {
      p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    },
  });
  assert.equal(badHttp.valid, false);

  const badKeys = validatePushSubscriptionInput({
    endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
    keys: { p256dh: 'short', auth: 'short' },
  });
  assert.equal(badKeys.valid, false);

  const valid = validatePushSubscriptionInput({
    endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
    keys: {
      p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    },
  });
  assert.equal(valid.valid, true);
});

test('sanitizeUploadFilename blocks path traversal and invalid characters', () => {
  assert.equal(sanitizeUploadFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeUploadFilename('bad file?.png'), null);
  assert.equal(sanitizeUploadFilename('img_1234_abcd.webp'), 'img_1234_abcd.webp');
});
