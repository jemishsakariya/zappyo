import { describe, expect, it } from 'vitest';

import {
  createRecoveryCodes,
  createTotpSecret,
  generateTotpCode,
  hashRecoveryCode,
  matchTotpCode,
  totpUri,
} from './totp.js';

const NOW = new Date('2026-12-05T10:00:15Z');
const STEP = Math.floor(NOW.getTime() / 30_000);
const secret = createTotpSecret();
const at = (offsetSeconds: number): Date => new Date(NOW.getTime() + offsetSeconds * 1000);

describe('TOTP codes', () => {
  it('makes a 160-bit base32 secret and an otpauth link for the account', () => {
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(totpUri(secret, 'admin@zappyo.games')).toBe(
      `otpauth://totp/Zappyo:admin%40zappyo.games?issuer=Zappyo&secret=${secret}&algorithm=SHA1&digits=6&period=30`,
    );
  });

  it('accepts the current code and returns its step', () => {
    expect(matchTotpCode(secret, generateTotpCode(secret, NOW), NOW)).toBe(STEP);
  });

  it('accepts a code one step early or late', () => {
    expect(matchTotpCode(secret, generateTotpCode(secret, at(-30)), NOW)).toBe(STEP - 1);
    expect(matchTotpCode(secret, generateTotpCode(secret, at(30)), NOW)).toBe(STEP + 1);
  });

  it('refuses a code two steps away, a wrong code and anything that is not six digits', () => {
    expect(matchTotpCode(secret, generateTotpCode(secret, at(-60)), NOW)).toBeNull();
    expect(matchTotpCode(secret, generateTotpCode(secret, at(60)), NOW)).toBeNull();
    const code = generateTotpCode(secret, NOW);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    expect(matchTotpCode(secret, wrong, NOW)).toBeNull();
    expect(matchTotpCode(secret, '12345', NOW)).toBeNull();
    expect(matchTotpCode(secret, 'abcdef', NOW)).toBeNull();
  });
});

describe('recovery codes', () => {
  it('makes ten different codes like abcde-fghjk', () => {
    const codes = createRecoveryCodes();

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    }
  });

  it('hashes the same code the same way whatever the case, spaces or hyphen', () => {
    expect(hashRecoveryCode('K7M2Q 9XW4P')).toBe(hashRecoveryCode('k7m2q-9xw4p'));
    expect(hashRecoveryCode('k7m2q-9xw4p')).not.toBe(hashRecoveryCode('k7m2q-9xw4q'));
  });
});
