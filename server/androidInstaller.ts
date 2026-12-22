import { createHash } from 'node:crypto';
import { createWriteStream, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Express } from 'express';

export function releaseAssetUrl(tag: string, asset: string) {
  return 'https://github.com/asheshshrestha55-droid/chatter1/releases/download/' +
    encodeURIComponent(tag) + '/' + encodeURIComponent(asset);
}

function registerRelease(
  app: Express,
  version: string,
  digest: string,
  maxSize: number,
  tag = 'expo-v' + version,
  asset = 'Chatter-' + version + '.apk'
) {
  const file = 'Chatter-' + version + '.apk';
  const source = releaseAssetUrl(tag, asset);
  let pending: Promise<string> | undefined;

  async function download() {
    const dir = await fs.mkdtemp(path.join(tmpdir(), 'chatter-apk-'));
    const target = path.join(dir, file);
    try {
      const response = await fetch(source, {signal: AbortSignal.timeout(90000)});
      if (!response.ok || !response.body) throw Error('Installer unavailable');
      const hash = createHash('sha256');
      let size = 0;
      const body = response.body;
      await pipeline(async function* () {
        for await (const chunk of body) {
          size += chunk.byteLength;
          if (size > maxSize) throw Error('Unexpected installer size');
          hash.update(chunk);
          yield chunk;
        }
      }, createWriteStream(target, {flags:'wx'}));
      if (hash.digest('hex') !== digest) throw Error('Unexpected Android release');
      return target;
    } catch (error) {
      await fs.rm(dir, {recursive:true, force:true});
      throw error;
    }
  }

  app.get(['/api/android/' + file, '/api/android/manual/' + file], async (_req, res) => {
    try {
      pending ??= download().catch(error => { pending = undefined; throw error; });
      const target = await pending;
      res.type('application/vnd.android.package-archive');
      res.download(target, file);
    } catch {
      res.status(503).type('text').send('Download unavailable. Go back and tap Backup download.');
    }
  });
}

export function registerInstaller(app: Express) {
  let latest = '';
  // Register signed releases oldest first. Raise minimum only for required upgrades.
  const publish = (
    version: string,
    digest: string,
    bytes: number,
    tag?: string,
    asset?: string
  ) => {
    registerRelease(app, version, digest, bytes, tag, asset);
    latest = version;
  };
  publish('0.5.0', '855b4745ff197624bc3ebf958dfa430d22191e9984d50988dc67f20e3a570259', 68860341);
  publish('0.7.0', '572a55e020cc7177742606b150357dfa26616945f0f499a52530a0b3039ba490', 68858761);
  publish('0.8.0', '9798c2370b945162fe72793e3b0e03ffbd6cf3505dc67d886d66000d44461006', 68924393);
  publish('0.9.0', 'bf7923b496a77f99f2a229ea1a5b3ad4e10f089437f8f5396adeb094bbd85ec6', 69267487);
  publish('0.10.0', '7f42e7f54b26d1d079962e406bf3223c97efbabf2a8ae9868011ae35eab41662', 69268479);
  publish('0.11.0', '1a8a9918c4654ac436190239a00562233d2c48581c319922ca964caa277e293f', 69269419);
  publish('0.12.0', 'b0794683f85608ba93b50a91fedd9c46a2859a60757136f5ec2f60b615f5dbbc', 69269163);
  // Current Capacitor APK release. GitHub's published asset is app-release.apk,
  // under the v1.1.115 tag; the app-facing route keeps a stable Chatter filename.
  publish(
    '1.1.115',
    'c53b1aba9a1d1461d4f8dc7c7f00873cb582a53a57035cf7b535eca075a3eecb',
    16302665,
    'v1.1.115',
    'app-release.apk'
  );
  // Latest build produced after fixing the update endpoint.
  publish(
    '1.1.116',
    '06cfc09b9ad93627a7760eb0a7ce8ca1cd1632e30cc0255a988d5c4572ee16d9',
    16302629,
    'v1.1.116',
    'app-release.apk'
  );
  app.get('/api/android/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({latest, minimum: '0.5.0'});
  });
}
