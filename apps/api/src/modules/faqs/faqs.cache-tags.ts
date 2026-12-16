/** Which website cache tags an FAQ change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/** Where a group's questions show, as far as the public can see it. */
export type FaqPlaceFacts =
  | { kind: 'game'; slug: string; isPublic: boolean }
  | { kind: 'category'; slug: string; isVisible: boolean }
  /** A game or category that is gone: no public page shows the group. */
  | { kind: 'gone' }
  /** The site FAQ page and the developer FAQs. */
  | { kind: 'site' };

/**
 * A game group refreshes the game's page while the game is public, a category group the category's page while
 * the category is visible, and a site or developer group `faqs`. A place the public cannot see refreshes
 * nothing.
 */
export function tagsForFaqChange(place: FaqPlaceFacts): CacheTag[] {
  switch (place.kind) {
    case 'game':
      return place.isPublic ? [cacheTags.game(place.slug)] : [];
    case 'category':
      return place.isVisible ? [cacheTags.category(place.slug)] : [];
    case 'gone':
      return [];
    case 'site':
      return [cacheTags.faqs()];
  }
}
