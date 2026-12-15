import { describe, expect, it } from 'vitest';

import { REVALIDATE_JOB_MAX_TAGS, REVALIDATE_WEB_CACHE } from './index.js';

describe('revalidate-web-cache', () => {
  it('carries a list of tags and nothing else', () => {
    const parse = (payload: unknown) => REVALIDATE_WEB_CACHE.payload.safeParse(payload).success;
    expect(parse({ tags: ['home', 'game:car-racing'] })).toBe(true);
    expect(parse({ tags: [] })).toBe(false);
    expect(parse({ tags: [''] })).toBe(false);
    expect(parse({ tags: ['home'], url: 'https://elsewhere.example' })).toBe(false);
    expect(parse({ tags: Array.from({ length: REVALIDATE_JOB_MAX_TAGS }, () => 'home') })).toBe(
      true,
    );
    expect(parse({ tags: Array.from({ length: REVALIDATE_JOB_MAX_TAGS + 1 }, () => 'home') })).toBe(
      false,
    );
  });

  it('runs on the maintenance queue and is retried while the website restarts', () => {
    expect(REVALIDATE_WEB_CACHE.queue).toBe('maintenance');
    expect(REVALIDATE_WEB_CACHE.attempts).toBeGreaterThan(1);
    expect(REVALIDATE_WEB_CACHE.jobId).toBeUndefined();
  });
});
