/** Signed URLs without a storage server: signing is local, so no request is sent. */
import { describe, expect, it } from 'vitest';

import { parseStorageConfig } from './config.js';
import { createStorage } from './storage.js';

const config = parseStorageConfig({
  STORAGE_ENDPOINT: 'http://garage:3900',
  STORAGE_PUBLIC_ENDPOINT: 'https://uploads.zappyo.test',
  STORAGE_REGION: 'garage',
  STORAGE_ACCESS_KEY_ID: 'GK-test',
  STORAGE_SECRET_ACCESS_KEY: 'a-very-secret-value',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.test',
  GAME_DOMAIN: 'play.zappyo.test',
  GAME_DOMAIN_PROTOCOL: 'https',
});

describe('signed URLs', () => {
  it('carry the public endpoint, never the internal one', async () => {
    const storage = createStorage(config);
    const key = 'uploads/0190a5e4-0000-7000-8000-000000000000/archive.zip';
    const urls = [
      await storage.signUploadPart('quarantine', key, 'upload-id', 1),
      await storage.signPutObject('quarantine', key, { contentType: 'application/zip' }),
      await storage.signGetObject('quarantine', key),
    ];
    for (const url of urls) {
      expect(new URL(url).origin).toBe('https://uploads.zappyo.test');
      expect(url).not.toContain('garage:3900');
      expect(url).not.toContain('a-very-secret-value');
    }
    storage.close();
  });
});

describe('signed downloads', () => {
  it('can ask the storage to answer as a named attachment', async () => {
    const storage = createStorage(config);
    const key = 'uploads/0190a5e4-0000-7000-8000-000000000000/archive.zip';
    const url = new URL(
      await storage.signGetObject('quarantine', key, 300, {
        contentDisposition: 'attachment; filename="game.zip"',
      }),
    );
    expect(url.searchParams.get('response-content-disposition')).toBe(
      'attachment; filename="game.zip"',
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    storage.close();
  });
});
