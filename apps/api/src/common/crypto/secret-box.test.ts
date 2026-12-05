import { describe, expect, it } from 'vitest';

import { createSecretBox, SecretDecryptionError } from './secret-box.js';

const KEY_ONE = { version: 1, key: Buffer.alloc(32, 1) };
const KEY_TWO = { version: 2, key: Buffer.alloc(32, 2) };

/** Change one character of the given part of a `version:nonce:ciphertext:tag` value. */
function tamper(stored: string, partIndex: number): string {
  const parts = stored.split(':');
  const part = parts[partIndex] ?? '';
  parts[partIndex] = (part.startsWith('A') ? 'B' : 'A') + part.slice(1);
  return parts.join(':');
}

describe('secret box', () => {
  it('encrypts and decrypts back to the same text', () => {
    const box = createSecretBox(KEY_ONE);

    const stored = box.encryptSecret('JBSWY3DPEHPK3PXP');

    expect(stored).toMatch(/^1:[\w-]+:[\w-]+:[\w-]+$/);
    expect(stored).not.toContain('JBSWY3DPEHPK3PXP');
    expect(box.decryptSecret(stored)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('uses a new nonce for every value', () => {
    const box = createSecretBox(KEY_ONE);

    expect(box.encryptSecret('same')).not.toBe(box.encryptSecret('same'));
  });

  it.each([
    ['ciphertext', 2],
    ['tag', 3],
    ['nonce', 1],
  ])('refuses a value whose %s was changed', (_part, index) => {
    const box = createSecretBox(KEY_ONE);
    const stored = box.encryptSecret('a secret long enough to tamper with');

    expect(() => box.decryptSecret(tamper(stored, index))).toThrow(SecretDecryptionError);
  });

  it('refuses a malformed value and an unknown key version', () => {
    const box = createSecretBox(KEY_ONE);

    expect(() => box.decryptSecret('not-encrypted')).toThrow(SecretDecryptionError);
    expect(() => box.decryptSecret(createSecretBox(KEY_TWO).encryptSecret('x'))).toThrow(
      /key version 2 is not configured/,
    );
  });

  it('reads values of an older key during a rotation and says they need re-encrypting', () => {
    const oldStored = createSecretBox(KEY_ONE).encryptSecret('rotate me');
    const box = createSecretBox(KEY_TWO, [KEY_ONE]);

    expect(box.decryptSecret(oldStored)).toBe('rotate me');
    expect(box.usesOldKey(oldStored)).toBe(true);
    expect(box.usesOldKey(box.encryptSecret('new'))).toBe(false);
  });

  it('refuses keys of the wrong size or a repeated version', () => {
    expect(() => createSecretBox({ version: 1, key: Buffer.alloc(16) })).toThrow(/32 bytes/);
    expect(() => createSecretBox(KEY_ONE, [KEY_ONE])).toThrow(/given twice/);
    expect(() => createSecretBox({ version: 0, key: Buffer.alloc(32) })).toThrow(/positive/);
  });
});
