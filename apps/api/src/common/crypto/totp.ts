/**
 * TOTP two-factor codes (kyp/backend/auth-and-permissions.md section 7): 6 digits, 30-second steps,
 * SHA-1 (what authenticator apps support), one step of clock drift accepted either way.
 */
import { Secret, TOTP } from 'otpauth';

import { randomBytes } from 'node:crypto';

import { sha256Hex } from './tokens.js';

const PERIOD_SECONDS = 30;
const ISSUER = 'Zappyo';

function totpFor(secretBase32: string, label = ''): TOTP {
  return new TOTP({
    issuer: ISSUER,
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: PERIOD_SECONDS,
    secret: Secret.fromBase32(secretBase32),
  });
}

/** A new random secret (160 bits), as base32 for authenticator apps. */
export function createTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

/** The `otpauth://` link an authenticator app reads from the QR code. */
export function totpUri(secretBase32: string, accountEmail: string): string {
  return totpFor(secretBase32, accountEmail).toString();
}

/** The code for a time; for tests and tools. */
export function generateTotpCode(secretBase32: string, at: Date): string {
  return totpFor(secretBase32).generate({ timestamp: at.getTime() });
}

/**
 * The 30-second step a code belongs to, or `null` when the code is wrong. The step is the current one, the
 * one before or the one after. Callers store the step to refuse the same code twice.
 */
export function matchTotpCode(secretBase32: string, code: string, at: Date): number | null {
  if (!/^\d{6}$/.test(code)) {
    return null;
  }
  const delta = totpFor(secretBase32).validate({ token: code, timestamp: at.getTime(), window: 1 });
  if (delta === null) {
    return null;
  }
  return Math.floor(at.getTime() / 1000 / PERIOD_SECONDS) + delta;
}

const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Ten single-use recovery codes like `k7m2q-9xw4p`: about 50 bits each. */
export function createRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const characters = [...randomBytes(10)].map(
      (byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length] ?? 'a',
    );
    return `${characters.slice(0, 5).join('')}-${characters.slice(5).join('')}`;
  });
}

/** Recovery codes are stored hashed. Case, spaces and hyphens do not matter when typing one. */
export function hashRecoveryCode(code: string): string {
  return sha256Hex(code.toLowerCase().replaceAll(/[\s-]/g, ''));
}
