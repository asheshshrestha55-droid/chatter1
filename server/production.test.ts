import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeUploadFilename } from './objectStorage.ts';
import { validatePushSubscriptionInput } from './push.ts';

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
