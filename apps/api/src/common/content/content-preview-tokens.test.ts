import { describe, expect, it } from 'vitest';

import {
  CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS,
  createContentPreviewTokens,
} from './content-preview-tokens.js';

const KEY = 'ab'.repeat(32);
const GRANT = {
  kind: 'page',
  itemId: '01a279cd-0000-7000-8000-000000000001',
  adminUserId: '01a279cd-0000-7000-8000-000000000002',
} as const;

describe('content preview tokens', () => {
  it('reads back what it issued, until it expires', () => {
    let time = 1_800_000_000_000;
    const tokens = createContentPreviewTokens({ encryptionKeyHex: KEY, now: () => time });
    const { token, expiresAt } = tokens.issue(GRANT);
    expect(expiresAt.getTime()).toBe(time + CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS * 1000);
    expect(tokens.read(token)).toEqual(GRANT);
    time += CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS * 1000 + 1000;
    expect(tokens.read(token)).toBeNull();
  });

  it('refuses a changed token and one signed with another key', () => {
    const tokens = createContentPreviewTokens({ encryptionKeyHex: KEY });
    const { token } = tokens.issue(GRANT);
    const [payload = '', signature = ''] = token.split('.');
    const forged = Buffer.from(
      Buffer.from(payload, 'base64url').toString().replace('page', 'blog-post'),
    ).toString('base64url');
    expect(tokens.read(`${forged}.${signature}`)).toBeNull();
    const other = createContentPreviewTokens({ encryptionKeyHex: 'cd'.repeat(32) });
    expect(other.read(token)).toBeNull();
  });
});
