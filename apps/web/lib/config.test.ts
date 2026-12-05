import { describe, expect, it } from 'vitest';

import { parseWebConfig, WebConfigError } from './config';

const VALID = {
  NODE_ENV: 'production',
  WEB_ORIGIN: 'https://zappyo.games/',
  API_INTERNAL_URL: 'http://api:4000',
  REVALIDATE_SECRET: 'x'.repeat(32),
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://media.zappyo.games/uploads/',
};

describe('parseWebConfig', () => {
  it('accepts a valid environment, trims trailing slashes and defaults to noindex', () => {
    expect(parseWebConfig(VALID)).toEqual({
      environment: 'production',
      webOrigin: 'https://zappyo.games',
      apiInternalUrl: 'http://api:4000',
      revalidateSecret: 'x'.repeat(32),
      allowIndexing: false,
      galleryEnabled: false,
      mediaOrigin: 'https://media.zappyo.games',
    });
    expect(parseWebConfig({ ...VALID, WEB_ALLOW_INDEXING: 'true' }).allowIndexing).toBe(true);
    expect(parseWebConfig({ ...VALID, WEB_ENABLE_GALLERY: 'true' }).galleryEnabled).toBe(true);
  });

  it.each([
    ['API_INTERNAL_URL', { API_INTERNAL_URL: undefined }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: 'not a url' }],
    ['WEB_ORIGIN', { WEB_ORIGIN: undefined }],
    ['REVALIDATE_SECRET', { REVALIDATE_SECRET: 'short' }],
    ['WEB_ALLOW_INDEXING', { WEB_ALLOW_INDEXING: 'yes' }],
    ['WEB_ENABLE_GALLERY', { WEB_ENABLE_GALLERY: '1' }],
    ['STORAGE_MEDIA_PUBLIC_BASE_URL', { STORAGE_MEDIA_PUBLIC_BASE_URL: undefined }],
  ])('refuses a missing or malformed %s and names it', (name, change) => {
    const parse = () => parseWebConfig({ ...VALID, ...change });
    expect(parse).toThrow(WebConfigError);
    expect(parse).toThrow(name);
  });

  it('never repeats the secret value in the message', () => {
    const secretLike = 'super-secret-but-too-short';
    expect(() => parseWebConfig({ ...VALID, REVALIDATE_SECRET: secretLike })).not.toThrow(
      secretLike,
    );
  });
});
