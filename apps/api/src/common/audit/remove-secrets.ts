/**
 * Turns audit details into plain JSON and replaces every value whose key names a secret, at any depth, so
 * a password, token, code or key can never reach the audit log (kyp/backend/security.md section 8).
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

/** What a removed value is replaced with, so a reader still sees that it was there (or changed). */
export const REMOVED = '[removed]';

/** Matched against the key with `-` and `_` taken out and in lower case. */
const SECRET_KEY =
  /password|token|secret|totp|recoverycode|otpauth|cookie|authorization|credential|apikey|privatekey|hash$/;

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key.replaceAll(/[-_]/g, '').toLowerCase());
}

export function removeSecrets(value: unknown): JsonValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => removeSecrets(item));
  }
  if (typeof value === 'object') {
    const result: JsonObject = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) {
        result[key] = isSecretKey(key) ? REMOVED : removeSecrets(item);
      }
    }
    return result;
  }
  return null;
}
