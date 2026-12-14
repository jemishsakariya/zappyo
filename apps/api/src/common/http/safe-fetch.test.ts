import { describe, expect, it } from 'vitest';

import {
  checkTarget,
  guardedLookup,
  isPublicAddress,
  safeFetch,
  type SafeFetchOptions,
} from './safe-fetch.js';

const ALLOW_GAMES_TEST = (host: string) => host === 'games.test' || host.endsWith('.games.test');

type Lookup = NonNullable<SafeFetchOptions['lookup']>;

function resolvingTo(...addresses: string[]): Lookup {
  return (_hostname, callback) => {
    callback(
      null,
      addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    );
  };
}

function options(overrides: Partial<SafeFetchOptions> = {}): SafeFetchOptions {
  return { isAllowedHost: ALLOW_GAMES_TEST, timeoutMs: 2_000, maxRedirects: 3, ...overrides };
}

describe('isPublicAddress', () => {
  it('accepts public IPv4 and IPv6 addresses', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700::1111']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
  });

  it('refuses private, loopback, link-local, reserved and special addresses', () => {
    for (const address of [
      '127.0.0.1',
      '127.255.255.254',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '192.0.2.10',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '64:ff9b::a00:1',
      '2002:a00:1::1',
      '2001:db8::1',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it('refuses anything that is not an address', () => {
    expect(isPublicAddress('games.test')).toBe(false);
    expect(isPublicAddress('')).toBe(false);
  });
});

describe('checkTarget', () => {
  const rules = { isAllowedHost: ALLOW_GAMES_TEST };

  it('passes an https address on a trusted host', () => {
    expect(checkTarget(new URL('https://play.games.test/game/1'), rules)).toBeNull();
    expect(checkTarget(new URL('https://games.test:443/'), rules)).toBeNull();
  });

  it('refuses http, credentials and other ports', () => {
    for (const address of [
      'http://games.test/',
      'ftp://games.test/',
      'https://user:secret@games.test/',
      'https://user@games.test/',
      'https://games.test:8443/',
    ]) {
      expect(checkTarget(new URL(address), rules)?.ok, address).toBe(false);
      expect(checkTarget(new URL(address), rules)).toMatchObject({ failure: 'NOT_HTTPS' });
    }
  });

  it('refuses a host that is not on the list', () => {
    expect(checkTarget(new URL('https://evil.test/'), rules)).toMatchObject({
      failure: 'DOMAIN_NOT_ALLOWED',
      message: 'evil.test is not on the trusted external domains list.',
    });
    // A look-alike that only ends with the same letters is not a subdomain.
    expect(checkTarget(new URL('https://evilgames.test/'), rules)).toMatchObject({
      failure: 'DOMAIN_NOT_ALLOWED',
    });
  });

  it('refuses a private address written as the host, even if the list would allow it', () => {
    const allowAll = { isAllowedHost: () => true };
    for (const address of [
      'https://127.0.0.1/',
      'https://10.0.0.8/',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/',
      'https://[::ffff:7f00:1]/',
      'https://0x7f.0.0.1/',
      'https://2130706433/',
    ]) {
      expect(checkTarget(new URL(address), allowAll), address).toMatchObject({
        failure: 'PRIVATE_ADDRESS',
      });
    }
  });
});

describe('safeFetch without a connection', () => {
  it('refuses a name that resolves to a private address before connecting', async () => {
    const result = await safeFetch(
      'https://games.test/',
      options({ lookup: resolvingTo('10.0.0.5') }),
    );
    expect(result).toEqual({
      ok: false,
      failure: 'PRIVATE_ADDRESS',
      message: 'games.test points to a private or reserved network.',
    });
  });

  it('refuses a name when any one of its addresses is private', async () => {
    const result = await safeFetch(
      'https://games.test/',
      options({ lookup: resolvingTo('8.8.8.8', '127.0.0.1') }),
    );
    expect(result).toMatchObject({ ok: false, failure: 'PRIVATE_ADDRESS' });
  });

  it('refuses link-local and IPv6 loopback answers', async () => {
    for (const address of ['169.254.169.254', '::1', 'fe80::1']) {
      const result = await safeFetch(
        'https://games.test/',
        options({ lookup: resolvingTo(address) }),
      );
      expect(result, address).toMatchObject({ ok: false, failure: 'PRIVATE_ADDRESS' });
    }
  });

  it('answers UNREACHABLE when the name does not exist', async () => {
    const result = await safeFetch(
      'https://missing.games.test/',
      options({
        lookup: (_hostname, callback) => {
          callback(Object.assign(new Error('not found'), { code: 'ENOTFOUND' }), []);
        },
      }),
    );
    expect(result).toEqual({
      ok: false,
      failure: 'UNREACHABLE',
      message: 'The domain missing.games.test could not be found.',
    });
  });

  it('refuses what is not an address, and http, before any lookup', async () => {
    let lookups = 0;
    const counting: Lookup = (_hostname, callback) => {
      lookups += 1;
      callback(null, [{ address: '8.8.8.8', family: 4 }]);
    };
    expect(await safeFetch('not a url', options({ lookup: counting }))).toMatchObject({
      failure: 'NOT_HTTPS',
      message: 'This is not a valid address.',
    });
    expect(await safeFetch('http://games.test/', options({ lookup: counting }))).toMatchObject({
      failure: 'NOT_HTTPS',
    });
    expect(await safeFetch('https://other.test/', options({ lookup: counting }))).toMatchObject({
      failure: 'DOMAIN_NOT_ALLOWED',
    });
    expect(lookups).toBe(0);
  });
});

describe('safeFetch with the system DNS', () => {
  it('looks a name up and refuses it when it is private (localhost)', async () => {
    const result = await safeFetch('https://localhost/', {
      isAllowedHost: () => true,
      timeoutMs: 2_000,
      maxRedirects: 0,
    });
    expect(result).toEqual({
      ok: false,
      failure: 'PRIVATE_ADDRESS',
      message: 'localhost points to a private or reserved network.',
    });
  });
});

describe('guardedLookup', () => {
  /** Calls the lookup the way Node's connection does and gives back what it answered. */
  function ask(
    lookup: Lookup,
    lookupOptions: { family?: number; all?: boolean },
  ): Promise<{ error: Error | null; answer: unknown; family: unknown }> {
    const guarded = guardedLookup(options({ lookup }));
    return new Promise((resolve) => {
      guarded(
        'games.test',
        lookupOptions,
        (error: Error | null, answer: unknown, family?: unknown) => {
          resolve({ error, answer, family });
        },
      );
    });
  }

  it('answers one address of the family asked for', async () => {
    const result = await ask(resolvingTo('8.8.8.8', '2606:4700::1111'), { family: 6 });
    expect(result).toEqual({ error: null, answer: '2606:4700::1111', family: 6 });
  });

  it('answers every address in the `all` form', async () => {
    const result = await ask(resolvingTo('8.8.8.8', '1.1.1.1'), { all: true });
    expect(result.error).toBeNull();
    expect(result.answer).toEqual([
      { address: '8.8.8.8', family: 4 },
      { address: '1.1.1.1', family: 4 },
    ]);
  });

  it('answers "not found" when the name has no address of the family asked for', async () => {
    const result = await ask(resolvingTo('8.8.8.8'), { family: 6 });
    expect(result.error).toMatchObject({
      code: 'ENOTFOUND',
      message: 'No address for games.test.',
    });
  });
});
