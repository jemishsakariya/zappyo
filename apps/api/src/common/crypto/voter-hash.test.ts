import { describe, expect, it } from 'vitest';

import { createIpHasher } from './ip-hash.js';
import { sha256Hex } from './tokens.js';
import { createVoterHasher } from './voter-hash.js';

const KEY = 'ab'.repeat(32);
const TOKEN = 'k'.repeat(43);

describe('createVoterHasher', () => {
  it('gives the same 64-hex hash for the same voter and another for another voter', () => {
    const hashVoter = createVoterHasher(KEY);
    expect(hashVoter(TOKEN)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashVoter(TOKEN)).toBe(hashVoter(TOKEN));
    expect(hashVoter('j'.repeat(43))).not.toBe(hashVoter(TOKEN));
  });

  it('depends on the key and on its own purpose, not only on the token', () => {
    expect(createVoterHasher(KEY)(TOKEN)).not.toBe(sha256Hex(TOKEN));
    expect(createVoterHasher(KEY)(TOKEN)).not.toBe(createVoterHasher('cd'.repeat(32))(TOKEN));
    expect(createVoterHasher(KEY)(TOKEN)).not.toBe(createIpHasher(KEY)(TOKEN));
  });
});
