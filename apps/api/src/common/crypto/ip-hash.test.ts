import { describe, expect, it } from 'vitest';

import { createIpHasher } from './ip-hash.js';
import { sha256Hex } from './tokens.js';

const KEY = 'ab'.repeat(32);

describe('createIpHasher', () => {
  it('gives the same 64-hex hash for the same address', () => {
    const hashIp = createIpHasher(KEY);
    expect(hashIp('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp('203.0.113.7')).toBe(hashIp('203.0.113.7'));
    expect(hashIp('203.0.113.8')).not.toBe(hashIp('203.0.113.7'));
  });

  it('depends on the key, so it is not a plain SHA-256 anyone can reverse', () => {
    expect(createIpHasher(KEY)('203.0.113.7')).not.toBe(sha256Hex('203.0.113.7'));
    expect(createIpHasher(KEY)('203.0.113.7')).not.toBe(
      createIpHasher('cd'.repeat(32))('203.0.113.7'),
    );
  });
});
