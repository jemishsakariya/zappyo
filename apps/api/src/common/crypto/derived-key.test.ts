import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { deriveSecret } from './derived-key.js';

const KEY = 'ab'.repeat(32);

describe('deriveSecret', () => {
  it('is the HMAC-SHA-256 of the label under the key, as 64 hex characters', () => {
    const expected = createHmac('sha256', Buffer.from(KEY, 'hex'))
      .update('zappyo-build-preview-token')
      .digest('hex');
    expect(deriveSecret(KEY, 'zappyo-build-preview-token')).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it('differs for another label and for another key, and is never the key itself', () => {
    const secret = deriveSecret(KEY, 'zappyo-build-preview-token');
    expect(deriveSecret(KEY, 'zappyo-ip-hash')).not.toBe(secret);
    expect(deriveSecret('cd'.repeat(32), 'zappyo-build-preview-token')).not.toBe(secret);
    expect(secret).not.toBe(KEY);
  });
});
