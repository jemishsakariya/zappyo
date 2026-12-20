import { describe, expect, it } from 'vitest';

import { parseOutsideTarget, parsePlayers } from './target.js';

describe('parseOutsideTarget', () => {
  it('works out every production host from the domain, each one label under it', () => {
    const target = parseOutsideTarget({ OUTSIDE_ACCESS_DOMAIN: 'zappyo.games' });

    expect(target.hosts).toEqual({
      web: 'zappyo.games',
      www: 'www.zappyo.games',
      admin: 'admin.zappyo.games',
      assets: 'assets.zappyo.games',
      uploads: 'uploads.zappyo.games',
      gameDomain: 'zappyo.games',
    });
    expect(target.sampleGameKey).toBe('gcheck01');
    expect(target.connectTo).toBeUndefined();
    expect(target.quarantineBucket).toBe('zappyo-quarantine');
    expect(target.players).toBeUndefined();
  });

  it('works out the staging hosts from the site host, the host prefix and the key letter', () => {
    const target = parseOutsideTarget({
      OUTSIDE_ACCESS_DOMAIN: 'zappyo.games',
      OUTSIDE_ACCESS_SITE_HOST: 'staging.zappyo.games',
      OUTSIDE_ACCESS_HOST_PREFIX: 'staging-',
      OUTSIDE_ACCESS_GAME_KEY_PREFIX: 's',
    });

    expect(target.hosts).toEqual({
      web: 'staging.zappyo.games',
      www: 'staging-www.zappyo.games',
      admin: 'staging-admin.zappyo.games',
      assets: 'staging-assets.zappyo.games',
      uploads: 'staging-uploads.zappyo.games',
      gameDomain: 'zappyo.games',
    });
    expect(target.sampleGameKey).toBe('scheck01');
  });

  it('refuses a key letter that is not one lowercase letter', () => {
    expect(() =>
      parseOutsideTarget({
        OUTSIDE_ACCESS_DOMAIN: 'zappyo.games',
        OUTSIDE_ACCESS_GAME_KEY_PREFIX: 'S1',
      }),
    ).toThrow(/OUTSIDE_ACCESS_GAME_KEY_PREFIX/);
  });

  it('reads the address to connect to, treating empty values as unset', () => {
    const target = parseOutsideTarget({
      OUTSIDE_ACCESS_DOMAIN: 'zappyo.test',
      OUTSIDE_ACCESS_CONNECT_TO: '127.0.0.1:18443',
      OUTSIDE_ACCESS_DRAFT_PAGE_URL: '',
    });

    expect(target.connectTo).toEqual({ address: '127.0.0.1', port: 18443 });
    expect(target.draftPageUrl).toBeUndefined();
  });

  it('names a wrong variable without repeating its value', () => {
    expect(() =>
      parseOutsideTarget({
        OUTSIDE_ACCESS_DOMAIN: 'https://zappyo.games/',
        OUTSIDE_ACCESS_CONNECT_TO: 'secret-host',
      }),
    ).toThrow(/OUTSIDE_ACCESS_DOMAIN[\s\S]*OUTSIDE_ACCESS_CONNECT_TO/);
    expect(() => parseOutsideTarget({ OUTSIDE_ACCESS_DOMAIN: 'bad value' })).not.toThrow(
      /bad value/,
    );
  });
});

describe('parsePlayers', () => {
  it('takes two accounts, passwords may hold a colon', () => {
    expect(parsePlayers('a@example.com:one:two,b@example.com:three')).toEqual([
      { email: 'a@example.com', password: 'one:two' },
      { email: 'b@example.com', password: 'three' },
    ]);
  });

  it('accepts register and nothing', () => {
    expect(parsePlayers('register')).toBe('register');
    expect(parsePlayers(undefined)).toBeUndefined();
  });

  it('refuses one account or a missing password', () => {
    expect(() => parsePlayers('a@example.com:one')).toThrow(/exactly two/);
    expect(() => parsePlayers('a@example.com:,b@example.com:x')).toThrow(/email:password/);
  });
});
