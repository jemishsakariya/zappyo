import { describe, expect, it } from 'vitest';

import { AdminLoginBodySchema, UpdateMyProfileBodySchema } from './admin-auth.schemas.js';

describe('AdminLoginBodySchema', () => {
  it('trims and lowercases the email', () => {
    expect(
      AdminLoginBodySchema.parse({ email: '  Admin@Zappyo.Games ', password: 'x' }).email,
    ).toBe('admin@zappyo.games');
  });

  it('refuses a bad email, an empty password and a password over 128 characters', () => {
    expect(AdminLoginBodySchema.safeParse({ email: 'nope', password: 'x' }).success).toBe(false);
    expect(AdminLoginBodySchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
    expect(
      AdminLoginBodySchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(129) }).success,
    ).toBe(false);
  });
});

describe('UpdateMyProfileBodySchema', () => {
  it('trims the name and refuses an empty one or one over 100 characters', () => {
    expect(UpdateMyProfileBodySchema.parse({ displayName: '  Ana ' })).toEqual({
      displayName: 'Ana',
    });
    expect(UpdateMyProfileBodySchema.safeParse({ displayName: '  ' }).success).toBe(false);
    expect(UpdateMyProfileBodySchema.safeParse({ displayName: 'x'.repeat(101) }).success).toBe(
      false,
    );
  });
});
