import { describe, expect, it } from 'vitest';

import { AdminNewPasswordSchema, isCommonPassword, PlayerNewPasswordSchema } from './passwords.js';

describe('admin passwords', () => {
  it('accepts a long password without forcing character classes', () => {
    expect(AdminNewPasswordSchema.safeParse('purple tiger walks home').success).toBe(true);
  });

  it('refuses short, too long and common passwords', () => {
    expect(AdminNewPasswordSchema.safeParse('short-pass1').success).toBe(false);
    expect(AdminNewPasswordSchema.safeParse('x'.repeat(129)).success).toBe(false);
    expect(AdminNewPasswordSchema.safeParse('Password1234').success).toBe(false);
  });

  it('spots obvious patterns', () => {
    for (const password of [
      'aaaaaaaaaaaa',
      '345678901234',
      'QWERTYUIOPQW',
      'mnbvcxzmnbvc',
      'Correct Horse Battery Staple',
    ]) {
      expect(isCommonPassword(password)).toBe(true);
    }
    expect(isCommonPassword('purple tiger walks home')).toBe(false);
  });
});

describe('player passwords', () => {
  it('accepts 8 characters or more', () => {
    expect(PlayerNewPasswordSchema.safeParse('blue fox').success).toBe(true);
    expect(PlayerNewPasswordSchema.safeParse('player password 123').success).toBe(true);
  });

  it('refuses short, too long and common passwords', () => {
    expect(PlayerNewPasswordSchema.safeParse('short12').success).toBe(false);
    expect(PlayerNewPasswordSchema.safeParse('x'.repeat(129)).success).toBe(false);
    for (const password of ['password', 'Password1', 'iloveyou', '12345678', 'qwerty123']) {
      expect(PlayerNewPasswordSchema.safeParse(password).success).toBe(false);
    }
  });
});
