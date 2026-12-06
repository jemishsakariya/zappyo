import { describe, expect, it } from 'vitest';

import { generateToken, randomHex, randomIndex, safeEqual, sha256Hex } from './tokens.js';

describe('tokens', () => {
  it('generates URL-safe tokens of 256 bits that differ every time', () => {
    const first = generateToken();
    const second = generateToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('generates random hex of the asked length', () => {
    expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('gives random indexes inside the range', () => {
    const seen = new Set(Array.from({ length: 300 }, () => randomIndex(3)));
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it('hashes with SHA-256 as 64 hex characters', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('compares strings safely', () => {
    expect(safeEqual('same', 'same')).toBe(true);
    expect(safeEqual('same', 'sane')).toBe(false);
    expect(safeEqual('short', 'longer value')).toBe(false);
  });
});
