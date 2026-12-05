import { describe, expect, it } from 'vitest';

import { hashPassword, PASSWORD_HASH_PARAMETERS, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('makes an argon2id hash that stores its parameters', async () => {
    const hash = await hashPassword('correct horse battery staple');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('verifies the right password and needs no re-hash', async () => {
    const hash = await hashPassword('correct horse battery staple');

    await expect(verifyPassword(hash, 'correct horse battery staple')).resolves.toEqual({
      valid: true,
      needsRehash: false,
    });
  });

  it('refuses a wrong password', async () => {
    const hash = await hashPassword('correct horse battery staple');

    await expect(verifyPassword(hash, 'Correct horse battery staple')).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it('asks for a re-hash when the hash uses older parameters', async () => {
    const oldHash = await hashPassword('correct horse battery staple', {
      ...PASSWORD_HASH_PARAMETERS,
      timeCost: 1,
    });

    await expect(verifyPassword(oldHash, 'correct horse battery staple')).resolves.toEqual({
      valid: true,
      needsRehash: true,
    });
  });

  it('treats a stored value that is not a hash as a wrong password', async () => {
    await expect(verifyPassword('not-a-hash', 'anything')).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });
});
