import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../logger/logger.js';
import { BOT_CHECK_TEST_TOKEN, createBotChecker } from './bot-check.js';
import { TURNSTILE_SITEVERIFY_URL, verifyTurnstileToken } from './turnstile.js';

const logger = createLogger({ level: 'silent' });
const SECRET = '1x0000000000000000000000000000000AA';

/** A fetch that answers with this JSON body and status, and records what it was sent. */
function answering(body: unknown, status = 200): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}

function turnstileChecker(fetchFunction: typeof fetch): ReturnType<typeof createBotChecker> {
  return createBotChecker({
    config: { mode: 'turnstile', secretKey: SECRET },
    logger,
    fetch: fetchFunction,
  });
}

describe('verifyTurnstileToken', () => {
  it('sends the secret, the token and the visitor’s address to siteverify', async () => {
    const fetchFunction = answering({ success: true });
    await expect(
      verifyTurnstileToken({
        secretKey: SECRET,
        token: 'token-1',
        remoteIp: '203.0.113.9',
        fetch: fetchFunction,
      }),
    ).resolves.toEqual({ outcome: 'pass' });

    const [url, init] = fetchFunction.mock.calls[0] ?? [];
    expect(url).toBe(TURNSTILE_SITEVERIFY_URL);
    expect(init?.method).toBe('POST');
    const sent: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '');
    expect(sent).toMatchObject({ secret: SECRET, response: 'token-1', remoteip: '203.0.113.9' });
    expect(sent).toHaveProperty('idempotency_key');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [['invalid-input-response'], 'fail'],
    [['timeout-or-duplicate'], 'fail'],
    [['missing-input-response'], 'fail'],
    [[], 'fail'],
    [['invalid-input-secret'], 'unavailable'],
    [['missing-input-secret'], 'unavailable'],
    [['internal-error'], 'unavailable'],
  ])('maps a refusal with %j to %s', async (errorCodes, outcome) => {
    const verdict = await verifyTurnstileToken({
      secretKey: SECRET,
      token: 'token-1',
      remoteIp: '203.0.113.9',
      fetch: answering({ success: false, 'error-codes': errorCodes }),
    });
    expect(verdict.outcome).toBe(outcome);
  });

  it('is unavailable on an HTTP error, an unreadable answer or a network failure', async () => {
    const base = { secretKey: SECRET, token: 't', remoteIp: '203.0.113.9' };
    await expect(
      verifyTurnstileToken({ ...base, fetch: answering({ success: true }, 500) }),
    ).resolves.toEqual({ outcome: 'unavailable', reason: 'HTTP 500' });
    await expect(
      verifyTurnstileToken({
        ...base,
        fetch: vi.fn<typeof fetch>(() => Promise.resolve(new Response('<html>'))),
      }),
    ).resolves.toEqual({ outcome: 'unavailable', reason: 'unreadable answer' });
    await expect(
      verifyTurnstileToken({ ...base, fetch: answering({ ok: 'yes' }) }),
    ).resolves.toEqual({ outcome: 'unavailable', reason: 'unexpected answer' });
    await expect(
      verifyTurnstileToken({
        ...base,
        fetch: vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed'))),
      }),
    ).resolves.toEqual({ outcome: 'unavailable', reason: 'network error' });
  });

  it('gives up after its time limit', async () => {
    const neverAnswers = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason instanceof Error ? init.signal.reason : new Error('abort'));
          });
        }),
    );
    await expect(
      verifyTurnstileToken({
        secretKey: SECRET,
        token: 't',
        remoteIp: '203.0.113.9',
        fetch: neverAnswers,
        timeoutMs: 20,
      }),
    ).resolves.toEqual({ outcome: 'unavailable', reason: 'timeout' });
  });
});

describe('createBotChecker', () => {
  it('passes a token Turnstile accepts', async () => {
    await expect(
      turnstileChecker(answering({ success: true })).verify('token', '203.0.113.9'),
    ).resolves.toBeUndefined();
  });

  it('refuses a missing or empty token without calling Turnstile', async () => {
    const fetchFunction = answering({ success: true });
    const checker = turnstileChecker(fetchFunction);
    await expect(checker.verify(undefined, '203.0.113.9')).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOT_CHECK_FAILED',
    });
    await expect(checker.verify('', '203.0.113.9')).rejects.toMatchObject({
      code: 'BOT_CHECK_FAILED',
    });
    expect(fetchFunction).not.toHaveBeenCalled();
  });

  it('answers 403 for a refused token and 503 when Turnstile cannot answer (fails closed)', async () => {
    await expect(
      turnstileChecker(
        answering({ success: false, 'error-codes': ['invalid-input-response'] }),
      ).verify('token', '203.0.113.9'),
    ).rejects.toMatchObject({ statusCode: 403, code: 'BOT_CHECK_FAILED' });
    await expect(
      turnstileChecker(answering({}, 502)).verify('token', '203.0.113.9'),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'BOT_CHECK_UNAVAILABLE',
      retryAfterSeconds: 60,
    });
  });

  it('in test mode accepts only the dummy token and never calls Cloudflare', async () => {
    const fetchFunction = answering({ success: true });
    const checker = createBotChecker({ config: { mode: 'test' }, logger, fetch: fetchFunction });
    await expect(checker.verify(BOT_CHECK_TEST_TOKEN, '203.0.113.9')).resolves.toBeUndefined();
    await expect(checker.verify('XXXX.DUMMY.TOKEN.XXXY', '203.0.113.9')).rejects.toMatchObject({
      code: 'BOT_CHECK_FAILED',
    });
    expect(fetchFunction).not.toHaveBeenCalled();
  });
});
