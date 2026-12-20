import { describe, expect, it } from 'vitest';

import { PasswordVerifierError, scramSha256Verifier } from './scram-verifier.js';

/** Made by PostgreSQL 18 (`CREATE ROLE … PASSWORD 'correct horse battery staple'`, then rolled back). */
const SERVER_VERIFIER =
  'SCRAM-SHA-256$4096:saiYnYwfbywpBYLqoUHH6A==$YN9mI4Nk+AqSii5vseS3HFBpzanIS3wvkRbJp3c7nRA=:JOTTD4Yo4qQ5U8ayzXmU13NDjKEhSzlBhNQt4rKOz6U=';

describe('scramSha256Verifier', () => {
  it('makes the verifier PostgreSQL makes for the same password and salt', () => {
    const salt = Buffer.from('saiYnYwfbywpBYLqoUHH6A==', 'base64');

    expect(scramSha256Verifier('correct horse battery staple', salt)).toBe(SERVER_VERIFIER);
  });

  it('uses a new random salt each time and never holds the password', () => {
    const first = scramSha256Verifier('a-long-app-password');
    const second = scramSha256Verifier('a-long-app-password');

    expect(first).toMatch(
      /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}:[A-Za-z0-9+/=]{44}$/,
    );
    expect(first).not.toBe(second);
    expect(first).not.toContain('a-long-app-password');
  });

  it('refuses a password that is empty or holds characters outside printable ASCII', () => {
    expect(() => scramSha256Verifier('')).toThrow(PasswordVerifierError);
    expect(() => scramSha256Verifier('pässword')).toThrow(PasswordVerifierError);
    expect(() => scramSha256Verifier('line\nbreak')).toThrow(/printable ASCII/);
  });
});
