import { describe, expect, it } from 'vitest';

import {
  PlayerChangePasswordBodySchema,
  PlayerCurrentSessionSchema,
  PlayerRegisterBodySchema,
  VerifyEmailBodySchema,
} from './player-auth.schemas.js';

describe('player auth contracts', () => {
  it('trims the name, lowercases the email and refuses unknown fields', () => {
    const parsed = PlayerRegisterBodySchema.parse({
      email: '  Pat@Example.COM ',
      password: 'blue fox jumps',
      displayName: '  Pat ',
    });
    expect(parsed).toEqual({
      email: 'pat@example.com',
      password: 'blue fox jumps',
      displayName: 'Pat',
    });
    expect(PlayerRegisterBodySchema.safeParse({ ...parsed, isAdmin: true }).success).toBe(false);
  });

  it('refuses an empty or too long name', () => {
    const base = { email: 'a@example.com', password: 'blue fox jumps' };
    expect(PlayerRegisterBodySchema.safeParse({ ...base, displayName: '   ' }).success).toBe(false);
    expect(
      PlayerRegisterBodySchema.safeParse({ ...base, displayName: 'x'.repeat(51) }).success,
    ).toBe(false);
  });

  it('needs a token from the link', () => {
    expect(VerifyEmailBodySchema.safeParse({ token: '' }).success).toBe(false);
    expect(VerifyEmailBodySchema.safeParse({ token: 'a'.repeat(43) }).success).toBe(true);
  });

  it('checks only the new password against the rules when changing it', () => {
    expect(
      PlayerChangePasswordBodySchema.safeParse({
        currentPassword: 'old',
        newPassword: 'blue fox jumps',
      }).success,
    ).toBe(true);
    expect(
      PlayerChangePasswordBodySchema.safeParse({ currentPassword: 'old', newPassword: 'password' })
        .success,
    ).toBe(false);
  });

  it('describes a visitor with nulls', () => {
    expect(PlayerCurrentSessionSchema.parse({ player: null, csrfToken: null })).toEqual({
      player: null,
      csrfToken: null,
    });
  });
});
