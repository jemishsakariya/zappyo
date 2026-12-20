/**
 * The policy pages seeded by `@zappyo/database` (P4-BE-12, texts from P8-BE-19) are stored as they are,
 * without the page editor: their text must already be what the sanitiser keeps, so the first save in the
 * admin panel changes nothing the editor did not change. The cookie policy must name the cookies the API
 * really sets.
 */
import { POLICY_PAGES } from '@zappyo/database/seed';
import { isReservedSlug, PAGE_CONTENT_HTML_MAX_LENGTH, PageSlugSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { playerSessionCookie, ratingVoterCookie } from '../../common/auth/session-cookie.js';
import { createHtmlSanitizer } from '../../common/html/sanitize.js';

const sanitize = createHtmlSanitizer({
  webOrigin: 'https://zappyo.games',
  mediaPublicBaseUrl: 'https://assets.zappyo.games',
  trustedLinkHosts: [],
});

describe('the seeded policy pages', () => {
  it.each(POLICY_PAGES)(
    '$slug has a valid page slug and text the sanitiser keeps as it is',
    (page) => {
      expect(PageSlugSchema.safeParse(page.slug).success).toBe(true);
      expect(isReservedSlug(page.slug)).toBe(false);
      expect(sanitize(page.contentHtml)).toBe(page.contentHtml);
      expect(page.contentHtml.length).toBeLessThanOrEqual(PAGE_CONTENT_HTML_MAX_LENGTH);
    },
  );

  it('the cookie policy names the cookies the API sets in production', () => {
    const cookiePolicy = POLICY_PAGES.find((page) => page.slug === 'cookie-policy');
    for (const cookie of [playerSessionCookie(true), ratingVoterCookie(true)]) {
      expect(cookiePolicy?.contentHtml).toContain(cookie.name);
    }
  });
});
