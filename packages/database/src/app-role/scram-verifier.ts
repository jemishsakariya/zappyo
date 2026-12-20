/**
 * The SCRAM-SHA-256 verifier PostgreSQL stores for a password (RFC 5802 and RFC 7677, the form libpq's
 * `PQencryptPasswordConn` makes). The app role's password reaches the server only as this verifier, so no
 * statement text the server might log (a failed statement, a slow one) ever holds the password itself.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

/** PostgreSQL's default `scram_iterations`. */
const SCRAM_ITERATIONS = 4096;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

/**
 * Printable ASCII only: SASLprep, which the server applies to the password at sign-in, leaves such a
 * password unchanged, so the verifier made here matches the one the server would make.
 */
const PRINTABLE_ASCII = /^[\x20-\x7e]+$/;

/** Thrown when a password cannot be turned into a verifier; the message never holds the password. */
export class PasswordVerifierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PasswordVerifierError';
  }
}

/**
 * The verifier of `password` as PostgreSQL stores it: `SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>`.
 * A random salt unless one is given (tests compare with a verifier the server made).
 */
export function scramSha256Verifier(
  password: string,
  salt: Buffer = randomBytes(SALT_BYTES),
): string {
  if (!PRINTABLE_ASCII.test(password)) {
    throw new PasswordVerifierError(
      'The password must be printable ASCII characters only (letters, digits and punctuation).',
    );
  }
  const saltedPassword = pbkdf2Sync(password, salt, SCRAM_ITERATIONS, KEY_BYTES, 'sha256');
  const clientKey = createHmac('sha256', saltedPassword).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', saltedPassword).update('Server Key').digest();
  return (
    `SCRAM-SHA-256$${String(SCRAM_ITERATIONS)}:${salt.toString('base64')}` +
    `$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
  );
}
