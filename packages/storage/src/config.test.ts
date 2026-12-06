import { describe, expect, it } from 'vitest';

import { parseStorageConfig, STORAGE_ENV_NAMES } from './config.js';

const LOCAL = {
  STORAGE_ENDPOINT: 'http://localhost:3900',
  STORAGE_REGION: 'garage',
  STORAGE_ACCESS_KEY_ID: 'GK-test',
  STORAGE_SECRET_ACCESS_KEY: 'a-very-secret-value',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'http://localhost:8080/',
  GAME_DOMAIN: 'games.localhost:8080',
  GAME_DOMAIN_PROTOCOL: 'http',
};

describe('parseStorageConfig', () => {
  it('reads the variables, with the default bucket names and no trailing slash on URLs', () => {
    expect(parseStorageConfig(LOCAL)).toEqual({
      endpoint: 'http://localhost:3900',
      publicEndpoint: 'http://localhost:3900',
      region: 'garage',
      accessKeyId: 'GK-test',
      secretAccessKey: 'a-very-secret-value',
      forcePathStyle: true,
      buckets: { quarantine: 'zappyo-quarantine', games: 'zappyo-games', media: 'zappyo-media' },
      mediaPublicBaseUrl: 'http://localhost:8080',
      gameDomain: 'games.localhost:8080',
      gameDomainProtocol: 'http',
    });
  });

  it('signs for STORAGE_PUBLIC_ENDPOINT when it is set (the address browsers reach)', () => {
    const config = parseStorageConfig({
      ...LOCAL,
      STORAGE_ENDPOINT: 'http://garage:3900',
      STORAGE_PUBLIC_ENDPOINT: 'http://localhost:3900/',
    });
    expect(config.endpoint).toBe('http://garage:3900');
    expect(config.publicEndpoint).toBe('http://localhost:3900');
    expect(() =>
      parseStorageConfig({ ...LOCAL, STORAGE_PUBLIC_ENDPOINT: 'ftp://storage' }),
    ).toThrow('STORAGE_PUBLIC_ENDPOINT');
  });

  it.each(Object.keys(LOCAL))('refuses to start without %s, and names it', (name) => {
    const env: Record<string, string | undefined> = { ...LOCAL, [name]: undefined };
    expect(() => parseStorageConfig(env)).toThrow(name);
    expect(() => parseStorageConfig({ ...LOCAL, [name]: '' })).toThrow(name);
  });

  it('never puts a secret value in the error', () => {
    expect(() => parseStorageConfig({ ...LOCAL, STORAGE_ENDPOINT: 'not a url' })).not.toThrow(
      'a-very-secret-value',
    );
  });

  it('refuses a bad bucket name, endpoint protocol or game domain', () => {
    expect(() => parseStorageConfig({ ...LOCAL, STORAGE_BUCKET_GAMES: 'Bad_Name' })).toThrow(
      'STORAGE_BUCKET_GAMES',
    );
    expect(() => parseStorageConfig({ ...LOCAL, STORAGE_ENDPOINT: 'ftp://storage' })).toThrow(
      'STORAGE_ENDPOINT',
    );
    expect(() =>
      parseStorageConfig({ ...LOCAL, GAME_DOMAIN: 'https://play.zappyo.games' }),
    ).toThrow('GAME_DOMAIN');
  });

  it('lists every variable it reads', () => {
    expect(STORAGE_ENV_NAMES).toEqual(
      expect.arrayContaining([...Object.keys(LOCAL), 'STORAGE_BUCKET_QUARANTINE']),
    );
  });
});
