import { describe, expect, it } from 'vitest';

import { parseWebConfig, WebConfigError } from './config';

const VALID = {
  NODE_ENV: 'production',
  WEB_ORIGIN: 'https://zappyo.games/',
  API_INTERNAL_URL: 'http://api:4000',
  REVALIDATE_SECRET: 'x'.repeat(32),
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://media.zappyo.games/uploads/',
  GAME_DOMAIN: 'play.zappyo.games',
  GAME_DOMAIN_PROTOCOL: 'https',
};

describe('parseWebConfig', () => {
  it('accepts a valid environment, trims trailing slashes and defaults to noindex', () => {
    expect(parseWebConfig(VALID)).toEqual({
      environment: 'production',
      webOrigin: 'https://zappyo.games',
      apiInternalUrl: 'http://api:4000',
      revalidateSecret: 'x'.repeat(32),
      apiWebsiteSecret: null,
      allowIndexing: false,
      galleryEnabled: false,
      adPlaceholders: false,
      trustedDomainsMaxAgeMs: 300_000,
      mediaOrigin: 'https://media.zappyo.games',
      gameDomain: 'play.zappyo.games',
      gameDomainProtocol: 'https',
      gameFrameSource: 'https://*.play.zappyo.games',
    });
    expect(parseWebConfig({ ...VALID, WEB_ALLOW_INDEXING: 'true' }).allowIndexing).toBe(true);
    expect(parseWebConfig({ ...VALID, WEB_ENABLE_GALLERY: 'true' }).galleryEnabled).toBe(true);
    expect(parseWebConfig({ ...VALID, WEB_SHOW_AD_PLACEHOLDERS: 'true' }).adPlaceholders).toBe(
      true,
    );
    expect(
      parseWebConfig({ ...VALID, WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '2' }).trustedDomainsMaxAgeMs,
    ).toBe(2_000);
  });

  it('reads the website secret: none when empty or unset, at least 32 characters', () => {
    expect(parseWebConfig({ ...VALID, API_WEBSITE_SECRET: '' }).apiWebsiteSecret).toBeNull();
    expect(parseWebConfig({ ...VALID, API_WEBSITE_SECRET: 'w'.repeat(32) }).apiWebsiteSecret).toBe(
      'w'.repeat(32),
    );
    expect(() => parseWebConfig({ ...VALID, API_WEBSITE_SECRET: 'short' })).toThrow(
      /API_WEBSITE_SECRET: must be at least 32 characters/,
    );
  });

  it('keeps the port of a local game domain in the frame source', () => {
    const local = { ...VALID, GAME_DOMAIN: 'games.localhost:8080', GAME_DOMAIN_PROTOCOL: 'http' };
    expect(parseWebConfig(local).gameFrameSource).toBe('http://*.games.localhost:8080');
  });

  it.each([
    ['API_INTERNAL_URL', { API_INTERNAL_URL: undefined }],
    ['API_INTERNAL_URL', { API_INTERNAL_URL: 'not a url' }],
    ['WEB_ORIGIN', { WEB_ORIGIN: undefined }],
    ['REVALIDATE_SECRET', { REVALIDATE_SECRET: 'short' }],
    ['WEB_ALLOW_INDEXING', { WEB_ALLOW_INDEXING: 'yes' }],
    ['WEB_ENABLE_GALLERY', { WEB_ENABLE_GALLERY: '1' }],
    ['WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS', { WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '0' }],
    ['WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS', { WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '1.5' }],
    ['WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS', { WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: 'soon' }],
    ['STORAGE_MEDIA_PUBLIC_BASE_URL', { STORAGE_MEDIA_PUBLIC_BASE_URL: undefined }],
    ['GAME_DOMAIN', { GAME_DOMAIN: undefined }],
    ['GAME_DOMAIN', { GAME_DOMAIN: 'Play.Zappyo.Games' }],
    ['GAME_DOMAIN', { GAME_DOMAIN: 'https://play.zappyo.games' }],
    ['GAME_DOMAIN_PROTOCOL', { GAME_DOMAIN_PROTOCOL: undefined }],
    ['GAME_DOMAIN_PROTOCOL', { GAME_DOMAIN_PROTOCOL: 'ftp' }],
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
