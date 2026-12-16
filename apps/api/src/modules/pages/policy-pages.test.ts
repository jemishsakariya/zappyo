/**
 * The policy pages seeded by `@zappyo/database` (P4-BE-12) are stored as they are, without the page editor:
 * their starter text must already be what the sanitiser keeps, so the first save in the admin panel changes
 * nothing the editor did not change.
 */
import { POLICY_PAGES } from '@zappyo/database/seed';
import { isReservedSlug, PageSlugSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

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
    },
  );
});
