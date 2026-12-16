import { describe, expect, it } from 'vitest';

import {
  ROBOTS_ALWAYS_DISALLOWED,
  SITEMAP_PAGE_SIZE,
  SitemapPageQuerySchema,
  SitemapParamsSchema,
} from './sitemap.schemas.js';

describe('sitemap contracts', () => {
  it('reads the page number from the query, from 1', () => {
    expect(SitemapPageQuerySchema.parse({})).toEqual({ page: 1 });
    expect(SitemapPageQuerySchema.parse({ page: '3' })).toEqual({ page: 3 });
    expect(SitemapPageQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(SitemapPageQuerySchema.safeParse({ page: '1.5' }).success).toBe(false);
  });

  it('knows the sitemap types only', () => {
    expect(SitemapParamsSchema.parse({ type: 'games' })).toEqual({ type: 'games' });
    expect(SitemapParamsSchema.safeParse({ type: 'users' }).success).toBe(false);
  });

  it('splits files at 5,000 URLs, under the 50,000 limit', () => {
    expect(SITEMAP_PAGE_SIZE).toBe(5000);
  });

  it('always disallows the personal, internal, admin and preview paths, but not search', () => {
    expect(ROBOTS_ALWAYS_DISALLOWED).toEqual(
      expect.arrayContaining([
        '/account',
        '/favorites',
        '/internal/',
        '/api/',
        '/admin/',
        '/preview/',
      ]),
    );
    expect(ROBOTS_ALWAYS_DISALLOWED).not.toContain('/search');
  });
});
