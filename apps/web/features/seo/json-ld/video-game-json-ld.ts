import type { PublicGame } from '@zappyo/validation';

import { isStructuredDataOn } from './structured-data-switches';
import type { JsonLdNode, JsonLdValue } from './types';

/**
 * The like share the page shows, as a rating out of 100 (P4-PL-01). The API sends `rating: null` below the
 * vote minimum (decision BE-0022), and the page then shows none, so neither does this.
 */
function aggregateRating(game: PublicGame): Record<string, JsonLdValue> {
  if (game.rating === null || !isStructuredDataOn(game.seo, 'AggregateRating')) {
    return {};
  }
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: game.rating.likePercent,
      bestRating: 100,
      worstRating: 0,
      ratingCount: game.rating.likes + game.rating.dislikes,
    },
  };
}

function organization(name: string, url: string | null): JsonLdValue {
  return { '@type': 'Organization', name, ...(url === null ? {} : { url }) };
}

/** The developer and the publisher, when the page names them. */
function credits(game: PublicGame): Record<string, JsonLdValue> {
  return {
    ...(game.developerName === ''
      ? {}
      : { author: organization(game.developerName, game.developerWebsite) }),
    ...(game.publisher === '' ? {} : { publisher: organization(game.publisher, null) }),
  };
}

/**
 * A game page's `VideoGame` (kyp/frontend/seo.md section 7): only what the page shows. `VideoGame` is a
 * `SoftwareApplication`, so it carries the software fields search engines read: free in any browser.
 * `null` when an admin turned the type off for the game.
 */
export function videoGameJsonLd(game: PublicGame, pageUrl: string): JsonLdNode | null {
  if (!isStructuredDataOn(game.seo, 'VideoGame')) {
    return null;
  }
  const images = [
    game.artworkUrl,
    game.iconUrl,
    ...game.screenshots.map((shot) => shot.url),
  ].filter((url): url is string => url !== null);
  return {
    '@type': 'VideoGame',
    name: game.title,
    description: game.shortDescription,
    url: pageUrl,
    ...(images.length === 0 ? {} : { image: images }),
    ...(game.categories.length === 0 ? {} : { genre: game.categories.map((item) => item.name) }),
    gamePlatform: 'Web browser',
    operatingSystem: 'Any',
    applicationCategory: 'GameApplication',
    inLanguage: game.language,
    ...credits(game),
    datePublished: game.releasedAt ?? game.publishedAt,
    dateModified: game.contentUpdatedAt ?? game.publishedAt,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    ...aggregateRating(game),
  };
}
