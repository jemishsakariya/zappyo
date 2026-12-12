import { describe, expect, it } from 'vitest';

import { AdminEnvError, parseAdminEnv } from './env';

const VALID = {
  NODE_ENV: 'production',
  ADMIN_ORIGIN: 'https://admin.zappyo.games/',
  WEB_ORIGIN: 'https://zappyo.games/',
  API_INTERNAL_URL: 'http://api:4000/',
  STORAGE_ENDPOINT: 'http://garage:3900',
  STORAGE_PUBLIC_ENDPOINT: 'https://upload.zappyo.games/',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.games',
};

describe('parseAdminEnv', () => {
  it('accepts a valid environment and trims trailing slashes', () => {
    expect(parseAdminEnv(VALID)).toEqual({
      environment: 'production',
      adminOrigin: 'https://admin.zappyo.games',
      webOrigin: 'https://zappyo.games',
      apiInternalUrl: 'http://api:4000',
      apiRewrite: false,
      galleryEnabled: false,
      storageUploadOrigin: 'https://upload.zappyo.games',
      mediaOrigin: 'https://assets.zappyo.games',
      mediaBaseUrl: 'https://assets.zappyo.games',
    });
    expect(
      parseAdminEnv({ ...VALID, STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://cdn.zappyo.games/assets/' })
        .mediaBaseUrl,
    ).toBe('https://cdn.zappyo.games/assets');
    expect(parseAdminEnv({ ...VALID, ADMIN_API_REWRITE: 'true' }).apiRewrite).toBe(true);
    expect(parseAdminEnv({ ...VALID, ADMIN_ENABLE_GALLERY: 'true' }).galleryEnabled).toBe(true);
  });

  it('sends uploads to STORAGE_ENDPOINT when STORAGE_PUBLIC_ENDPOINT is empty or missing', () => {
    for (const value of ['', undefined]) {
      expect(parseAdminEnv({ ...VALID, STORAGE_PUBLIC_ENDPOINT: value }).storageUploadOrigin).toBe(
        'http://garage:3900',
      );
    }
  });

  it('defaults to development when NODE_ENV is not set', () => {
    expect(parseAdminEnv({ ...VALID, NODE_ENV: undefined }).environment).toBe('development');
  });

  it.each([
    ['ADMIN_ORIGIN', { ADMIN_ORIGIN: undefined }],
    ['ADMIN_ORIGIN', { ADMIN_ORIGIN: 'admin.zappyo.games' }],
    ['WEB_ORIGIN', { WEB_ORIGIN: undefined }],
    ['WEB_ORIGIN', { WEB_ORIGIN: 'ftp://zappyo.games' }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: undefined }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: 'not a url' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
    ['ADMIN_API_REWRITE', { ADMIN_API_REWRITE: 'yes' }],
    ['ADMIN_ENABLE_GALLERY', { ADMIN_ENABLE_GALLERY: '1' }],
    ['STORAGE_ENDPOINT', { STORAGE_ENDPOINT: undefined }],
    ['STORAGE_PUBLIC_ENDPOINT', { STORAGE_PUBLIC_ENDPOINT: 'ftp://upload.zappyo.games' }],
    ['STORAGE_MEDIA_PUBLIC_BASE_URL', { STORAGE_MEDIA_PUBLIC_BASE_URL: undefined }],
  ])('refuses a missing or malformed %s and names it', (name, change) => {
    const parse = () => parseAdminEnv({ ...VALID, ...change });
    expect(parse).toThrow(AdminEnvError);
    expect(parse).toThrow(name);
  });

  it('names every bad variable at once', () => {
    const parse = () => parseAdminEnv({});
    expect(parse).toThrow(/ADMIN_ORIGIN[\s\S]*API_INTERNAL_URL/);
  });
});
