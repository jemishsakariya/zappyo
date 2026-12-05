/**
 * Encryption of secrets stored in the database: TOTP secrets, ad provider credentials, secret settings
 * (kyp/backend/security.md section 5). AES-256-GCM with a new random nonce for every value, stored as
 * `version:nonce:ciphertext:tag` (each part base64url). The version names the key, so the key can be
 * rotated: new values use the current key and a script re-encrypts old values while both keys are set.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export interface EncryptionKey {
  /** A positive whole number. Written in front of every value encrypted with this key. */
  version: number;
  /** Exactly 32 bytes. */
  key: Buffer;
}

export interface SecretBox {
  encryptSecret(plainText: string): string;
  /** Throws `SecretDecryptionError` when the value was changed, is malformed or its key is not set. */
  decryptSecret(stored: string): string;
  /** True when the value was encrypted with an older key and should be re-encrypted. */
  usesOldKey(stored: string): boolean;
}

/** Build the secret box from the API config (`config.encryption`, keys as hex). */
export function secretBoxFromConfig(encryption: {
  current: { version: number; keyHex: string };
  previous: ReadonlyArray<{ version: number; keyHex: string }>;
}): SecretBox {
  const toKey = ({ version, keyHex }: { version: number; keyHex: string }): EncryptionKey => ({
    version,
    key: Buffer.from(keyHex, 'hex'),
  });
  return createSecretBox(toKey(encryption.current), encryption.previous.map(toKey));
}

export class SecretDecryptionError extends Error {
  constructor(reason: string) {
    super(`Cannot decrypt the stored secret: ${reason}.`);
    this.name = 'SecretDecryptionError';
  }
}

/**
 * @param current The key new values are encrypted with.
 * @param previous Older keys that can still decrypt, during a rotation.
 */
export function createSecretBox(
  current: EncryptionKey,
  previous: readonly EncryptionKey[] = [],
): SecretBox {
  const keys = new Map<number, Buffer>();
  for (const { version, key } of [current, ...previous]) {
    if (!Number.isInteger(version) || version < 1) {
      throw new Error(
        `Encryption key version must be a positive whole number, got ${String(version)}.`,
      );
    }
    if (key.length !== KEY_BYTES) {
      throw new Error(
        `Encryption key version ${String(version)} must be ${String(KEY_BYTES)} bytes.`,
      );
    }
    if (keys.has(version)) {
      throw new Error(`Encryption key version ${String(version)} is given twice.`);
    }
    keys.set(version, key);
  }

  function parse(stored: string): {
    version: number;
    nonce: Buffer;
    cipherText: Buffer;
    tag: Buffer;
  } {
    const parts = stored.split(':');
    const [versionText = '', nonceText = '', cipherText = '', tagText = ''] = parts;
    const version = Number(versionText);
    if (parts.length !== 4 || !/^\d+$/.test(versionText)) {
      throw new SecretDecryptionError('the value is not in version:nonce:ciphertext:tag form');
    }
    const nonce = Buffer.from(nonceText, 'base64url');
    const tag = Buffer.from(tagText, 'base64url');
    if (nonce.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
      throw new SecretDecryptionError('the nonce or tag has the wrong length');
    }
    return { version, nonce, cipherText: Buffer.from(cipherText, 'base64url'), tag };
  }

  return {
    encryptSecret(plainText) {
      const nonce = randomBytes(NONCE_BYTES);
      const cipher = createCipheriv(ALGORITHM, current.key, nonce, { authTagLength: TAG_BYTES });
      const cipherText = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
      return [
        String(current.version),
        nonce.toString('base64url'),
        cipherText.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
      ].join(':');
    },

    decryptSecret(stored) {
      const { version, nonce, cipherText, tag } = parse(stored);
      const key = keys.get(version);
      if (key === undefined) {
        throw new SecretDecryptionError(`key version ${String(version)} is not configured`);
      }
      try {
        const decipher = createDecipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(cipherText), decipher.final()]).toString('utf8');
      } catch {
        throw new SecretDecryptionError('the value was changed or the key is wrong');
      }
    },

    usesOldKey(stored) {
      return parse(stored).version !== current.version;
    },
  };
}
