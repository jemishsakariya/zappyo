import { describe, expect, it } from 'vitest';

import { AdminNewPasswordSchema, isCommonPassword } from './passwords.js';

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
