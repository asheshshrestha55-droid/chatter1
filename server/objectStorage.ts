import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { UPLOADS_DIR } from './store.ts';

const RESOLVED_UPLOADS_DIR = path.resolve(UPLOADS_DIR);
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp4: 'audio/mp4',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
};

interface S3Config {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl?: string;
  forcePathStyle: boolean;
}

function readS3Config(): S3Config | null {
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  const region = process.env.S3_REGION?.trim() || 'auto';
  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  const publicUrl = process.env.S3_PUBLIC_URL?.trim() || undefined;
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === 'true' || Boolean(endpoint);
  return {
    bucket,
    region,
    endpoint,
    accessKeyId,
    secretAccessKey,
    publicUrl,
    forcePathStyle,
  };
}

let cachedS3Client: { key: string; client: S3Client } | null = null;

function getS3Client(cfg: S3Config): S3Client {
  const cacheKey = `${cfg.bucket}|${cfg.region}|${cfg.endpoint ?? ''}|${cfg.accessKeyId}`;
  if (cachedS3Client && cachedS3Client.key === cacheKey) {
    return cachedS3Client.client;
  }
  const client = new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  cachedS3Client = { key: cacheKey, client };
  return client;
}

export function isObjectStorageS3Enabled(): boolean {
  return readS3Config() !== null;
}

export function sanitizeUploadFilename(filename: string): string | null {
  const base = path.basename(filename);
  if (!SAFE_FILENAME_RE.test(base)) {
    return null;
  }
  return base;
}

export async function saveUploadedImage(params: {
  buffer: Buffer;
  ext: string;
}): Promise<{ url: string; key: string; driver: 's3' | 'local' }> {
  const normalizedExt = params.ext === 'jpeg' ? 'jpg' : params.ext;
  const contentType = MIME_BY_EXT[normalizedExt] ?? 'application/octet-stream';
  const id = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${normalizedExt}`;

  const s3Cfg = readS3Config();
  if (s3Cfg) {
    const objectKey = `uploads/${id}`;
    const client = getS3Client(s3Cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: s3Cfg.bucket,
        Key: objectKey,
        Body: params.buffer,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      })
    );
    const publicBase = s3Cfg.publicUrl?.replace(/\/+$/, '');
    const url = publicBase ? `${publicBase}/${objectKey}` : `/api/uploads/${id}`;
    return { url, key: id, driver: 's3' };
  }

  fs.mkdirSync(RESOLVED_UPLOADS_DIR, { recursive: true });
  const targetPath = path.resolve(RESOLVED_UPLOADS_DIR, id);
  if (!targetPath.startsWith(RESOLVED_UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, params.buffer);
  return { url: `/api/uploads/${id}`, key: id, driver: 'local' };
}

export async function loadUploadedImage(filename: string): Promise<
  | { kind: 'file'; filePath: string; contentType: string }
  | { kind: 'buffer'; buffer: Buffer; contentType: string }
  | null
> {
  const safeName = sanitizeUploadFilename(filename);
  if (!safeName) return null;

  const ext = path.extname(safeName).replace('.', '').toLowerCase();
  const fallbackMime = MIME_BY_EXT[ext] ?? 'application/octet-stream';

  const resolvedTarget = path.resolve(RESOLVED_UPLOADS_DIR, safeName);
  if (
    resolvedTarget.startsWith(RESOLVED_UPLOADS_DIR + path.sep) &&
    fs.existsSync(resolvedTarget)
  ) {
    return { kind: 'file', filePath: resolvedTarget, contentType: fallbackMime };
  }

  const s3Cfg = readS3Config();
  if (s3Cfg) {
    try {
      const client = getS3Client(s3Cfg);
      const output = await client.send(
        new GetObjectCommand({
          Bucket: s3Cfg.bucket,
          Key: `uploads/${safeName}`,
        })
      );
      if (!output.Body) return null;
      const bytes = await output.Body.transformToByteArray();
      return {
        kind: 'buffer',
        buffer: Buffer.from(bytes),
        contentType: output.ContentType || fallbackMime,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function getUploadStorageStats(): Promise<{
  driver: 's3' | 'local';
  uploadCount: number;
  uploadBytes: number;
}> {
  const s3Cfg = readS3Config();
  if (s3Cfg) {
    try {
      const client = getS3Client(s3Cfg);
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: s3Cfg.bucket,
          Prefix: 'uploads/',
          MaxKeys: 1000,
        })
      );
      const items = res.Contents ?? [];
      let totalBytes = 0;
      for (const obj of items) {
        totalBytes += obj.Size ?? 0;
      }
      return {
        driver: 's3',
        uploadCount: items.length,
        uploadBytes: totalBytes,
      };
    } catch {
      // Fallback to local stats if S3 listing fails
    }
  }

  try {
    const files = fs.readdirSync(RESOLVED_UPLOADS_DIR);
    let totalBytes = 0;
    let count = 0;
    for (const file of files) {
      const full = path.resolve(RESOLVED_UPLOADS_DIR, file);
      if (!full.startsWith(RESOLVED_UPLOADS_DIR + path.sep)) continue;
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        count += 1;
        totalBytes += stat.size;
      }
    }
    return { driver: 'local', uploadCount: count, uploadBytes: totalBytes };
  } catch {
    return { driver: 'local', uploadCount: 0, uploadBytes: 0 };
  }
}
