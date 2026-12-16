/**
 * Cloudflare Turnstile's server check (decision 0029): one `siteverify` call per token, with a 3-second
 * limit. It only maps Cloudflare's answer to `pass`, `fail` or `unavailable`; what each means for the
 * request is decided in bot-check.ts.
 */
import { z } from 'zod';

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TURNSTILE_TIMEOUT_MS = 3_000;

export type TurnstileVerdict =
  | { outcome: 'pass' }
  | { outcome: 'fail'; errorCodes: string[] }
  /** Cloudflare could not answer, or refused our secret: nobody can pass until it is fixed. */
  | { outcome: 'unavailable'; reason: string };

/** The fields of Cloudflare's answer we use; anything else is ignored. */
const SiteverifyAnswerSchema = z.object({
  success: z.boolean(),
  'error-codes': z.array(z.string()).default([]),
});

/**
 * Error codes that mean our side is wrong (the secret) or Cloudflare's: the visitor did nothing wrong, so
 * the answer is "try again later", never "you are a bot".
 */
const PROVIDER_ERROR_CODES: ReadonlySet<string> = new Set([
  'missing-input-secret',
  'invalid-input-secret',
  'internal-error',
]);

export interface TurnstileRequest {
  secretKey: string;
  token: string;
  /** The visitor's address, which Cloudflare compares with the one that solved the widget. */
  remoteIp: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export async function verifyTurnstileToken({
  secretKey,
  token,
  remoteIp,
  fetch: fetchFunction = fetch,
  timeoutMs = TURNSTILE_TIMEOUT_MS,
}: TurnstileRequest): Promise<TurnstileVerdict> {
  let response: Response;
  try {
    response = await fetchFunction(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        secret: secretKey,
        response: token,
        remoteip: remoteIp,
        // Lets Cloudflare answer a repeated call the same way instead of "duplicate".
        idempotency_key: globalThis.crypto.randomUUID(),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network error';
    return { outcome: 'unavailable', reason };
  }
  if (!response.ok) {
    return { outcome: 'unavailable', reason: `HTTP ${String(response.status)}` };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { outcome: 'unavailable', reason: 'unreadable answer' };
  }
  const answer = SiteverifyAnswerSchema.safeParse(body);
  if (!answer.success) {
    return { outcome: 'unavailable', reason: 'unexpected answer' };
  }
  if (answer.data.success) {
    return { outcome: 'pass' };
  }
  const errorCodes = answer.data['error-codes'];
  const providerError = errorCodes.find((code) => PROVIDER_ERROR_CODES.has(code));
  if (providerError !== undefined) {
    return { outcome: 'unavailable', reason: providerError };
  }
  return { outcome: 'fail', errorCodes };
}
