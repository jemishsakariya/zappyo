import type { PublicBlogPost } from '@zappyo/validation';

import { organizationId } from './site-json-ld';
import { isStructuredDataOn } from './structured-data-switches';
import type { JsonLdNode } from './types';

/**
 * A blog post's `BlogPosting` (kyp/frontend/seo.md section 7): headline, image, author, dates and the site
 * as publisher. `null` when an admin turned the type off for the post.
 */
export function blogPostingJsonLd(
  post: PublicBlogPost,
  pageUrl: string,
  origin: string,
): JsonLdNode | null {
  if (!isStructuredDataOn(post.seo, 'BlogPosting')) {
    return null;
  }
  return {
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    url: pageUrl,
    mainEntityOfPage: pageUrl,
    ...(post.featuredImageUrl === null ? {} : { image: [post.featuredImageUrl] }),
    ...(post.author === null ? {} : { author: { '@type': 'Person', name: post.author.name } }),
    ...(post.category === null ? {} : { articleSection: post.category.name }),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    publisher: { '@id': organizationId(origin) },
  };
}
