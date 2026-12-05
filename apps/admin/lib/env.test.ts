import { describe, expect, it } from 'vitest';

import { AdminEnvError, parseAdminEnv } from './env';

const VALID = {
  NODE_ENV: 'production',
  ADMIN_ORIGIN: 'https://admin.zappyo.games/',
  API_INTERNAL_URL: 'http://api:4000/',
};

describe('parseAdminEnv', () => {
  it('accepts a valid environment and trims trailing slashes', () => {
    expect(parseAdminEnv(VALID)).toEqual({
      environment: 'production',
      adminOrigin: 'https://admin.zappyo.games',
      apiInternalUrl: 'http://api:4000',
      apiRewrite: false,
      galleryEnabled: false,
    });
    expect(parseAdminEnv({ ...VALID, ADMIN_API_REWRITE: 'true' }).apiRewrite).toBe(true);
    expect(parseAdminEnv({ ...VALID, ADMIN_ENABLE_GALLERY: 'true' }).galleryEnabled).toBe(true);
  });

  it('defaults to development when NODE_ENV is not set', () => {
    expect(parseAdminEnv({ ...VALID, NODE_ENV: undefined }).environment).toBe('development');
  });

  it.each([
    ['ADMIN_ORIGIN', { ADMIN_ORIGIN: undefined }],
    ['ADMIN_ORIGIN', { ADMIN_ORIGIN: 'admin.zappyo.games' }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: undefined }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: 'not a url' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
    ['ADMIN_API_REWRITE', { ADMIN_API_REWRITE: 'yes' }],
    ['ADMIN_ENABLE_GALLERY', { ADMIN_ENABLE_GALLERY: '1' }],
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
