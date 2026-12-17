import { describe, expect, it } from 'vitest';

import { createIpHasher } from './ip-hash.js';
import { createKeyedHasher } from './keyed-hash.js';
import { sha256Hex } from './tokens.js';
import { createVoterHasher } from './voter-hash.js';

const HASH_KEY = 'ab'.repeat(32);

describe('createKeyedHasher', () => {
  it('gives the same 64-hex hash for the same key, label and value', () => {
    const hash = createKeyedHasher(HASH_KEY, 'zappyo-test');
    expect(hash('value')).toMatch(/^[0-9a-f]{64}$/);
    expect(hash('value')).toBe(createKeyedHasher(HASH_KEY, 'zappyo-test')('value'));
  });

  it('gives another hash for another label or another key, and never the plain SHA-256', () => {
    const hash = createKeyedHasher(HASH_KEY, 'zappyo-test')('value');
    expect(createKeyedHasher(HASH_KEY, 'zappyo-other')('value')).not.toBe(hash);
    expect(createKeyedHasher('cd'.repeat(32), 'zappyo-test')('value')).not.toBe(hash);
    expect(hash).not.toBe(sha256Hex('value'));
  });

  it('is what the IP and voter hashers use, each with its own label', () => {
    expect(createIpHasher(HASH_KEY)('203.0.113.7')).toBe(
      createKeyedHasher(HASH_KEY, 'zappyo-ip-hash')('203.0.113.7'),
    );
    expect(createVoterHasher(HASH_KEY)('voter')).toBe(
      createKeyedHasher(HASH_KEY, 'zappyo-rating-voter')('voter'),
    );
  });
});
