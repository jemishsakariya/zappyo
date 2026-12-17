/**
 * The storage package against a real Garage (kyp/backend/testing.md: storage is never mocked). Needs
 * `docker compose up -d` and `pnpm storage:bootstrap`.
 */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';

import { afterAll, describe, expect, inject, it } from 'vitest';

import { parseStorageConfig } from './config.js';
import { StorageError } from './errors.js';
import { storageKeys } from './keys.js';
import { createStorage, type ObjectHeaders } from './storage.js';

const config = parseStorageConfig(inject('storageEnv'));
const storage = createStorage(config);
/** Everything this run writes is under `uploads/{run}/`, deleted at the end. */
const run = randomUUID();
const keyOf = (path: string): string => storageKeys.uploadFile(run, path);

const MIB = 1024 * 1024;

const HEADERS: ObjectHeaders = {
  contentType: 'application/javascript',
  contentEncoding: 'br',
  cacheControl: 'public, max-age=31536000, immutable, no-transform',
  metadata: { 'checksum-sha256': 'abc123' },
};

afterAll(async () => {
  await storage.deletePrefix('quarantine', `uploads/${run}/`);
  await storage.deletePrefix('media', `uploads/${run}/`);
  storage.close();
});

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof StorageError ? error.code : 'OTHER';
  }
  return undefined;
}

describe('objects', () => {
  it('stores, reads, describes and deletes a file with its headers', async () => {
    const key = keyOf('Build/game.js.br');
    await storage.putObject('quarantine', key, Buffer.from('compressed bytes'), HEADERS);

    const info = await storage.headObject('quarantine', key);
    expect(info).toMatchObject({
      size: 16,
      contentType: 'application/javascript',
      contentEncoding: 'br',
      cacheControl: 'public, max-age=31536000, immutable, no-transform',
      metadata: { 'checksum-sha256': 'abc123' },
    });
    expect(info?.etag).not.toBe('');

    const stream = await storage.getObjectStream('quarantine', key);
    expect((await buffer(stream)).toString()).toBe('compressed bytes');

    await storage.deleteObject('quarantine', key);
    expect(await storage.headObject('quarantine', key)).toBeNull();
  });

  it('streams a file larger than one part without knowing its length', async () => {
    const key = keyOf('big/data.bin');
    const size = 9 * MIB + 123;
    const chunks = (function* () {
      for (let sent = 0; sent < size; sent += MIB) {
        yield Buffer.alloc(Math.min(MIB, size - sent), 7);
      }
    })();
    await storage.putObject('quarantine', key, Readable.from(chunks), {
      contentType: 'application/octet-stream',
    });
    expect((await storage.headObject('quarantine', key))?.size).toBe(size);
  });

  it('copies with the same headers, or with new ones', async () => {
    const source = { bucket: 'quarantine' as const, key: keyOf('copy/source.js') };
    await storage.putObject(source.bucket, source.key, 'console.log(1)', HEADERS);

    const same = { bucket: 'media' as const, key: keyOf('copy/same.js') };
    await storage.copyObject(source, same);
    expect(await storage.headObject(same.bucket, same.key)).toMatchObject({
      contentType: 'application/javascript',
      contentEncoding: 'br',
      cacheControl: 'public, max-age=31536000, immutable, no-transform',
      metadata: { 'checksum-sha256': 'abc123' },
    });

    // Copying an object onto itself with new headers, as `apply-build-headers` does.
    await storage.copyObject(source, source, {
      contentType: 'text/javascript',
      cacheControl: 'no-store',
      metadata: { 'checksum-sha256': 'abc123', isolation: 'on' },
    });
    const replaced = await storage.headObject(source.bucket, source.key);
    expect(replaced).toMatchObject({
      contentType: 'text/javascript',
      cacheControl: 'no-store',
      metadata: { 'checksum-sha256': 'abc123', isolation: 'on' },
    });
    expect(replaced?.contentEncoding).toBeUndefined();
  });

  it('lists and deletes a whole prefix, and only that prefix', async () => {
    for (const path of ['set/a.txt', 'set/b/c.txt', 'set-other/d.txt']) {
      await storage.putObject('quarantine', keyOf(path), path, { contentType: 'text/plain' });
    }
    const prefix = `uploads/${run}/files/set/`;
    const listed: string[] = [];
    for await (const object of storage.listObjects('quarantine', prefix)) {
      listed.push(object.key);
    }
    expect(listed.sort()).toEqual([keyOf('set/a.txt'), keyOf('set/b/c.txt')]);

    expect(await storage.deletePrefix('quarantine', prefix)).toBe(2);
    expect(await storage.headObject('quarantine', keyOf('set/a.txt'))).toBeNull();
    expect(await storage.headObject('quarantine', keyOf('set-other/d.txt'))).not.toBeNull();
  });

  it('answers NOT_FOUND for a missing file, and refuses bad keys and prefixes', async () => {
    expect(await storage.headObject('quarantine', keyOf('missing.txt'))).toBeNull();
    expect(await codeOf(storage.getObjectStream('quarantine', keyOf('missing.txt')))).toBe(
      'NOT_FOUND',
    );
    await storage.deleteObject('quarantine', keyOf('missing.txt'));
    expect(await codeOf(storage.getObjectStream('quarantine', '../secret'))).toBe('INVALID_KEY');
    expect(await codeOf(storage.deletePrefix('quarantine', 'uploads'))).toBe('INVALID_KEY');
  });
});

describe('multipart uploads', () => {
  async function putPart(url: string, body: Buffer): Promise<{ status: number; etag: string }> {
    const response = await fetch(url, { method: 'PUT', body });
    return { status: response.status, etag: response.headers.get('etag') ?? '' };
  }

  it('starts, uploads parts with signed URLs, lists them, completes and keeps the headers', async () => {
    const key = storageKeys.uploadArchive(run);
    const uploadId = await storage.startMultipartUpload('quarantine', key, {
      contentType: 'application/zip',
    });
    const first = await putPart(
      await storage.signUploadPart('quarantine', key, uploadId, 1),
      Buffer.alloc(5 * MIB, 1),
    );
    const second = await putPart(
      await storage.signUploadPart('quarantine', key, uploadId, 2),
      Buffer.alloc(1_000, 2),
    );
    expect([first.status, second.status]).toEqual([200, 200]);

    const parts = await storage.listUploadedParts('quarantine', key, uploadId);
    expect(parts.map(({ partNumber, size }) => ({ partNumber, size }))).toEqual([
      { partNumber: 1, size: 5 * MIB },
      { partNumber: 2, size: 1_000 },
    ]);

    const done = await storage.completeMultipartUpload('quarantine', key, uploadId, [
      { partNumber: 2, etag: second.etag },
      { partNumber: 1, etag: first.etag },
    ]);
    expect(done.size).toBe(5 * MIB + 1_000);
    expect((await storage.headObject('quarantine', key))?.contentType).toBe('application/zip');
  });

  it('aborts an upload and frees it', async () => {
    const key = keyOf('aborted.zip');
    const uploadId = await storage.startMultipartUpload('quarantine', key, {
      contentType: 'application/zip',
    });
    await putPart(await storage.signUploadPart('quarantine', key, uploadId, 1), Buffer.from('x'));
    await storage.abortMultipartUpload('quarantine', key, uploadId);
    expect(await codeOf(storage.listUploadedParts('quarantine', key, uploadId))).toBe('NOT_FOUND');
    expect(await storage.headObject('quarantine', key)).toBeNull();
  });

  it('a signed part URL cannot write another key or read anything', async () => {
    const key = keyOf('target.zip');
    const uploadId = await storage.startMultipartUpload('quarantine', key, {
      contentType: 'application/zip',
    });
    const url = new URL(await storage.signUploadPart('quarantine', key, uploadId, 1));

    const otherKey = new URL(url);
    otherKey.pathname = url.pathname.replace('target.zip', 'other.zip');
    expect((await putPart(otherKey.toString(), Buffer.from('x'))).status).toBe(403);
    expect((await fetch(url, { method: 'GET' })).status).toBe(403);
    await storage.abortMultipartUpload('quarantine', key, uploadId);
  });

  it('a signed part URL is refused once it has expired', async () => {
    const key = keyOf('expired.zip');
    const uploadId = await storage.startMultipartUpload('quarantine', key, {
      contentType: 'application/zip',
    });
    const url = await storage.signUploadPart('quarantine', key, uploadId, 1, 1);
    // The signature's time is in whole seconds, so two full seconds are surely past its one second.
    await new Promise((resolve) => setTimeout(resolve, 2_100));
    // Garage answers 400 "Date is too old", S3 itself 403 "Request has expired": refused either way.
    const refused = await fetch(url, { method: 'PUT', body: Buffer.from('x') });
    expect([400, 403]).toContain(refused.status);
    expect(await refused.text()).toMatch(/too old|expired/i);
    expect(await storage.listUploadedParts('quarantine', key, uploadId)).toEqual([]);
    await storage.abortMultipartUpload('quarantine', key, uploadId);
  });

  it('refuses a part number outside 1 to 10,000', async () => {
    await expect(storage.signUploadPart('quarantine', keyOf('x.zip'), 'id', 0)).rejects.toThrow(
      RangeError,
    );
  });
});

describe('signed single-file URLs', () => {
  it('upload only with the signed content type, and download one private file', async () => {
    const key = keyOf('cover.png');
    const url = await storage.signPutObject('quarantine', key, { contentType: 'image/png' });

    const wrongType = await fetch(url, {
      method: 'PUT',
      body: 'png bytes',
      headers: { 'content-type': 'text/html' },
    });
    expect(wrongType.status).toBe(403);
    const right = await fetch(url, {
      method: 'PUT',
      body: 'png bytes',
      headers: { 'content-type': 'image/png' },
    });
    expect(right.status).toBe(200);

    const download = await fetch(await storage.signGetObject('quarantine', key));
    expect(download.status).toBe(200);
    expect(await download.text()).toBe('png bytes');
  });
});

describe('bucket CORS', () => {
  it('sets rules a browser preflight obeys, reads them back, and removes them', async () => {
    const before = await storage.getBucketCors('media');
    const rule = {
      allowedOrigins: ['http://cors-test.localhost:3001'],
      allowedMethods: ['PUT'],
      allowedHeaders: ['*'],
      exposeHeaders: ['ETag'],
      maxAgeSeconds: 600,
    };
    try {
      await storage.setBucketCors('media', [rule]);
      expect(await storage.getBucketCors('media')).toEqual([rule]);

      const preflight = (origin: string): Promise<Response> =>
        fetch(`${config.endpoint}/${config.buckets.media}/${keyOf('cors.bin')}`, {
          method: 'OPTIONS',
          headers: { origin, 'access-control-request-method': 'PUT' },
        });
      const allowed = await preflight('http://cors-test.localhost:3001');
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get('access-control-allow-origin')).toBe(
        'http://cors-test.localhost:3001',
      );
      expect(allowed.headers.get('access-control-expose-headers')?.toLowerCase()).toContain('etag');
      // Another origin's preflight is refused, so the browser never sends the upload.
      expect((await preflight('http://evil.localhost')).status).toBe(403);

      await storage.setBucketCors('media', []);
      expect(await storage.getBucketCors('media')).toEqual([]);
    } finally {
      await storage.setBucketCors('media', before);
    }
  });
});

describe('health', () => {
  it('passes when every bucket answers', async () => {
    await expect(storage.checkStorageHealth()).resolves.toBeUndefined();
  });

  it('fails UNAVAILABLE when storage cannot be reached, ACCESS_DENIED with a wrong secret', async () => {
    const unreachable = createStorage({ ...config, endpoint: 'http://127.0.0.1:1' });
    expect(await codeOf(unreachable.checkStorageHealth(1_000))).toBe('UNAVAILABLE');
    unreachable.close();

    const wrongSecret = createStorage({ ...config, secretAccessKey: 'not-the-secret' });
    expect(await codeOf(wrongSecret.checkStorageHealth())).toBe('ACCESS_DENIED');
    wrongSecret.close();
  });
});
