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
  GAME_DOMAIN: 'play.zappyo.games',
  GAME_DOMAIN_PROTOCOL: 'https',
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
      gameDomain: 'play.zappyo.games',
      gameDomainProtocol: 'https',
      gameFrameSource: 'https://*.play.zappyo.games',
      monitoring: { dsn: null, environment: 'production', release: null },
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

  it('reads the error tracker settings and names a bad DSN without its value (P8-PL-08)', () => {
    expect(
      parseAdminEnv({ ...VALID, SENTRY_DSN: 'https://public@o1.ingest.sentry.io/5' }).monitoring,
    ).toEqual({
      dsn: 'https://public@o1.ingest.sentry.io/5',
      environment: 'production',
      release: null,
    });
    const parse = () =>
      parseAdminEnv({ ...VALID, SENTRY_DSN: 'https://public:hidden-part@x.example/1' });
    expect(parse).toThrow(/SENTRY_DSN/);
    expect(parse).not.toThrow(/hidden-part/);
  });

  it('frames games from every host of a local game domain with its port', () => {
    const local = { ...VALID, GAME_DOMAIN: 'games.localhost:8080', GAME_DOMAIN_PROTOCOL: 'http' };
    expect(parseAdminEnv(local).gameFrameSource).toBe('http://*.games.localhost:8080');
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
    ['GAME_DOMAIN', { GAME_DOMAIN: undefined }],
    ['GAME_DOMAIN', { GAME_DOMAIN: 'Play.Zappyo.Games' }],
    ['GAME_DOMAIN', { GAME_DOMAIN: 'https://play.zappyo.games' }],
    ['GAME_DOMAIN_PROTOCOL', { GAME_DOMAIN_PROTOCOL: undefined }],
    ['GAME_DOMAIN_PROTOCOL', { GAME_DOMAIN_PROTOCOL: 'ftp' }],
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
