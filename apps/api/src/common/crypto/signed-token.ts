/**
 * Signed, self-contained tokens: preview, content preview, submission upload and submission status tokens
 * (kyp/backend/auth-and-permissions.md section 12). HMAC-SHA-256 with a dedicated secret per purpose; each
 * token carries its purpose, the id it is for and an expiry, and grants nothing else.
 *
 * Form: `base64url(JSON payload).base64url(signature)`. The payload is readable, so it never holds secrets.
 */
import { createHmac } from 'node:crypto';

import { z } from 'zod';

import { safeEqual } from './tokens.js';

const MIN_SECRET_BYTES = 32;

const PayloadSchema = z.object({
  purpose: z.string(),
  subject: z.string(),
  expiresAt: z.number().int(),
});

export interface SignedTokenPayload {
  purpose: string;
  /** The id the token is for, for example a build id or a submission id. */
  subject: string;
  /** Unix time in seconds. */
  expiresAt: number;
}

export interface TokenSigner {
  sign(subject: string, lifetimeSeconds: number): string;
  /** The payload of a valid, unexpired token for this purpose; `null` for anything else. */
  verify(token: string): SignedTokenPayload | null;
}

export interface TokenSignerOptions {
  purpose: string;
  /** At least 32 bytes, used for this purpose only. */
  secret: string;
  /** Current time in milliseconds. Tests pass a fixed clock. */
  now?: () => number;
}

export function createTokenSigner({
  purpose,
  secret,
  now = Date.now,
}: TokenSignerOptions): TokenSigner {
  if (Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    throw new Error(
      `The secret for "${purpose}" tokens must be at least ${String(MIN_SECRET_BYTES)} bytes.`,
    );
  }
  const signatureOf = (encodedPayload: string): string =>
    createHmac('sha256', secret).update(encodedPayload).digest('base64url');

  return {
    sign(subject, lifetimeSeconds) {
      const payload: SignedTokenPayload = {
        purpose,
        subject,
        expiresAt: Math.floor(now() / 1000) + lifetimeSeconds,
      };
      const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
      return `${encodedPayload}.${signatureOf(encodedPayload)}`;
    },

    verify(token) {
      const [encodedPayload = '', signature = '', extra] = token.split('.');
      if (extra !== undefined || !safeEqual(signature, signatureOf(encodedPayload))) {
        return null;
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
      } catch {
        return null;
      }
      const parsed = PayloadSchema.safeParse(decoded);
      if (!parsed.success || parsed.data.purpose !== purpose) {
        return null;
      }
      return parsed.data.expiresAt > Math.floor(now() / 1000) ? parsed.data : null;
    },
  };
}
