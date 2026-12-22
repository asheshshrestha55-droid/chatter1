import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseAssetUrl } from './androidInstaller.ts';

test('releaseAssetUrl points at the published GitHub tag and asset name', () => {
  assert.equal(
    releaseAssetUrl('v1.1.115', 'app-release.apk'),
    'https://github.com/asheshshrestha55-droid/chatter1/releases/download/v1.1.115/app-release.apk'
  );
});

test('releaseAssetUrl safely encodes tag and asset path segments', () => {
  assert.equal(
    releaseAssetUrl('preview build', 'chatter test.apk'),
    'https://github.com/asheshshrestha55-droid/chatter1/releases/download/preview%20build/chatter%20test.apk'
  );
});
