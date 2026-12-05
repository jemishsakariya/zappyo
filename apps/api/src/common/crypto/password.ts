/**
 * Password hashing with argon2id (kyp/backend/auth-and-permissions.md section 2). The parameters live only
 * here. Each hash stores the parameters it was made with, so they can be raised later: `verifyPassword`
 * then says `needsRehash` and the login stores a new hash.
 */
import argon2 from 'argon2';

/** OWASP Password Storage Cheat Sheet: argon2id, 19 MiB memory, 2 iterations, 1 lane. */
export const PASSWORD_HASH_PARAMETERS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export interface PasswordHashParameters {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

export interface PasswordCheck {
  valid: boolean;
  /** The password was right but the hash uses older parameters: hash it again and store the new hash. */
  needsRehash: boolean;
}

export async function hashPassword(
  password: string,
  parameters: PasswordHashParameters = PASSWORD_HASH_PARAMETERS,
): Promise<string> {
  return argon2.hash(password, { ...parameters, type: argon2.argon2id });
}

/** A stored value that is not an argon2 hash counts as a wrong password, never as an error. */
export async function verifyPassword(
  storedHash: string,
  password: string,
  parameters: PasswordHashParameters = PASSWORD_HASH_PARAMETERS,
): Promise<PasswordCheck> {
  let valid: boolean;
  try {
    valid = await argon2.verify(storedHash, password);
  } catch {
    return { valid: false, needsRehash: false };
  }
  return { valid, needsRehash: valid && argon2.needsRehash(storedHash, parameters) };
}
