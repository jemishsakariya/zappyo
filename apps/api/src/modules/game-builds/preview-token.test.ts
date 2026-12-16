import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createTokenSigner } from '../../common/crypto/index.js';
import { createPreviewTokens, PREVIEW_TOKEN_LIFETIME_SECONDS } from './preview-token.js';

const KEY = 'ab'.repeat(32);
const OTHER_KEY = 'cd'.repeat(32);
const START = Date.parse('2026-12-06T10:00:00Z');
const GRANT = {
  kind: 'game' as const,
  gameKey: 'g7k2m9xq',
  buildId: '0190f0f0-0000-7000-8000-000000000001',
  adminUserId: '0190f0f0-0000-7000-8000-000000000002',
};

function tokensAt(time: { now: number }, encryptionKeyHex = KEY) {
  return createPreviewTokens({ encryptionKeyHex, now: () => time.now });
}

describe('preview tokens', () => {
  it('read back the game key, build and admin they were issued for', () => {
    const tokens = tokensAt({ now: START });
    const issued = tokens.issue(GRANT);
    expect(tokens.read(issued.token)).toEqual(GRANT);
    expect(issued.expiresAt).toBe(START / 1000 + 900);
  });

  it('last 15 minutes', () => {
    const time = { now: START };
    const tokens = tokensAt(time);
    const { token } = tokens.issue(GRANT);
    expect(PREVIEW_TOKEN_LIFETIME_SECONDS).toBe(900);

    time.now = START + 899_000;
    expect(tokens.read(token)).toEqual(GRANT);
    time.now = START + 900_000;
    expect(tokens.read(token)).toBeNull();
  });

  it('use only characters the proxy accepts as the first path segment', () => {
    const { token } = tokensAt({ now: START }).issue(GRANT);
    expect(token).toMatch(/^[A-Za-z0-9_~.-]{16,1024}$/);
  });

  it('refuse a token with a changed payload or signature', () => {
    const tokens = tokensAt({ now: START });
    const { token } = tokens.issue(GRANT);
    const [payload = '', signature = ''] = token.split('.');
    const otherBuild = Buffer.from(
      Buffer.from(payload, 'base64url')
        .toString('utf8')
        .replace(GRANT.buildId, '0190f0f0-0000-7000-8000-000000000009'),
    ).toString('base64url');

    expect(tokens.read(`${otherBuild}.${signature}`)).toBeNull();
    expect(tokens.read(`${payload}.${signature.slice(0, -2)}AA`)).toBeNull();
    expect(tokens.read(`${token}.extra`)).toBeNull();
    expect(tokens.read('')).toBeNull();
  });

  it('refuse a token signed with another encryption key', () => {
    const { token } = tokensAt({ now: START }, OTHER_KEY).issue(GRANT);
    expect(tokensAt({ now: START }).read(token)).toBeNull();
  });

  it('are signed with a key derived for previews, not with the encryption key itself', () => {
    const { token } = tokensAt({ now: START }).issue(GRANT);
    const withRawKey = createTokenSigner({
      purpose: 'build-preview',
      secret: KEY,
      now: () => START,
    });
    expect(withRawKey.verify(token)).toBeNull();

    const derived = createHmac('sha256', Buffer.from(KEY, 'hex'))
      .update('zappyo-build-preview-token')
      .digest('hex');
    const withDerivedKey = createTokenSigner({
      purpose: 'build-preview',
      secret: derived,
      now: () => START,
    });
    expect(withDerivedKey.verify(token)?.subject).toBe(
      `${GRANT.gameKey}:${GRANT.buildId}:${GRANT.adminUserId}`,
    );
  });

  it('refuse a validly signed token whose subject is not three parts, or four for a submission', () => {
    const derived = createHmac('sha256', Buffer.from(KEY, 'hex'))
      .update('zappyo-build-preview-token')
      .digest('hex');
    const signer = createTokenSigner({
      purpose: 'build-preview',
      secret: derived,
      now: () => START,
    });
    const tokens = tokensAt({ now: START });

    expect(tokens.read(signer.sign('g7k2m9xq:build', 900))).toBeNull();
    expect(tokens.read(signer.sign('g7k2m9xq:build:admin:extra', 900))).toBeNull();
    expect(tokens.read(signer.sign('submission:key:build', 900))).toBeNull();
    expect(tokens.read(signer.sign('submission:key:build:admin:extra', 900))).toBeNull();
    expect(tokens.read(signer.sign('a::c', 900))).toBeNull();
    expect(tokens.read(signer.sign('a:b:c', 900))).toEqual({
      kind: 'game',
      gameKey: 'a',
      buildId: 'b',
      adminUserId: 'c',
    });
  });

  it('keep a submission preview apart from a game build preview', () => {
    const tokens = tokensAt({ now: START });
    const submission = {
      kind: 'submission' as const,
      previewKey: 'g7k2m9xq',
      buildId: GRANT.buildId,
      adminUserId: GRANT.adminUserId,
    };
    const { token } = tokens.issue(submission);
    expect(tokens.read(token)).toEqual(submission);
    // The same key, build and admin as a game grant: the kind tells them apart.
    expect(tokens.read(tokens.issue(GRANT).token)).toEqual(GRANT);
    expect(tokens.read(token)).not.toEqual(GRANT);
  });
});
