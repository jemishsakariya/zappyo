import { describe, expect, it } from 'vitest';

import { createTokenSigner } from './signed-token.js';

const SECRET = 'a-test-secret-that-is-at-least-32-bytes-long';
const START = Date.parse('2026-12-05T10:00:00Z');

function signerAt(
  time: { now: number },
  purpose = 'build-preview',
): ReturnType<typeof createTokenSigner> {
  return createTokenSigner({ purpose, secret: SECRET, now: () => time.now });
}

describe('signed tokens', () => {
  it('verifies its own token and returns the payload', () => {
    const time = { now: START };
    const signer = signerAt(time);

    const token = signer.sign('build_123', 900);

    expect(signer.verify(token)).toEqual({
      purpose: 'build-preview',
      subject: 'build_123',
      expiresAt: START / 1000 + 900,
    });
  });

  it('rejects a token after it expires', () => {
    const time = { now: START };
    const signer = signerAt(time);
    const token = signer.sign('build_123', 900);

    time.now = START + 900_000;

    expect(signer.verify(token)).toBeNull();
  });

  it('rejects a token whose payload was changed', () => {
    const time = { now: START };
    const signer = signerAt(time);
    const [, signature] = signer.sign('build_123', 900).split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        purpose: 'build-preview',
        subject: 'build_999',
        expiresAt: START / 1000 + 900,
      }),
    ).toString('base64url');

    expect(signer.verify(`${forgedPayload}.${signature ?? ''}`)).toBeNull();
  });

  it('rejects a token made for another purpose or with another secret', () => {
    const time = { now: START };
    const previewToken = signerAt(time, 'content-preview').sign('page_1', 900);
    const otherSecret = createTokenSigner({
      purpose: 'build-preview',
      secret: 'another-secret-that-is-also-32-bytes-or-more',
      now: () => time.now,
    }).sign('build_123', 900);

    expect(signerAt(time).verify(previewToken)).toBeNull();
    expect(signerAt(time).verify(otherSecret)).toBeNull();
  });

  it.each(['', 'garbage', 'a.b.c', '.'])('rejects the malformed token %j', (token) => {
    expect(signerAt({ now: START }).verify(token)).toBeNull();
  });

  it('refuses a short secret', () => {
    expect(() => createTokenSigner({ purpose: 'x', secret: 'short' })).toThrow(/at least 32 bytes/);
  });
});
