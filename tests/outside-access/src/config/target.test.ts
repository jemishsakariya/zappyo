import { describe, expect, it } from 'vitest';

import { parseOutsideTarget, parsePlayers } from './target.js';

describe('parseOutsideTarget', () => {
  it('works out every host from the domain', () => {
    const target = parseOutsideTarget({ OUTSIDE_ACCESS_DOMAIN: 'staging.zappyo.games' });

    expect(target.hosts).toEqual({
      web: 'staging.zappyo.games',
      admin: 'admin.staging.zappyo.games',
      assets: 'assets.staging.zappyo.games',
      uploads: 'uploads.staging.zappyo.games',
      gameDomain: 'play.staging.zappyo.games',
    });
    expect(target.connectTo).toBeUndefined();
    expect(target.quarantineBucket).toBe('zappyo-quarantine');
    expect(target.players).toBeUndefined();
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
