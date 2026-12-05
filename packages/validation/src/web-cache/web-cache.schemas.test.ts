import { describe, expect, it } from 'vitest';

import { REVALIDATE_MAX_TAGS, RevalidateRequestSchema } from './web-cache.schemas.js';

describe('RevalidateRequestSchema', () => {
  it('accepts a list of tags', () => {
    expect(RevalidateRequestSchema.parse({ tags: ['settings', 'game:car-racing'] })).toEqual({
      tags: ['settings', 'game:car-racing'],
    });
  });

  it.each([
    ['no tags', { tags: [] }],
    ['an empty tag', { tags: [''] }],
    ['a tag over 256 characters', { tags: ['x'.repeat(257)] }],
    ['too many tags', { tags: Array.from({ length: REVALIDATE_MAX_TAGS + 1 }, () => 'games') }],
    ['an unknown field', { tags: ['games'], all: true }],
    ['a missing list', {}],
  ])('refuses %s', (_name, body) => {
    expect(RevalidateRequestSchema.safeParse(body).success).toBe(false);
  });
});
