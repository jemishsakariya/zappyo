import type {
  PreviewBlogPost,
  PublicBlogCategory,
  PublicBlogPost,
  PublicBlogPostListItem,
} from '@zappyo/validation';

/** A post card as `GET /v1/blog/posts` gives it, for unit and component tests. */
export function blogPostListItem(
  overrides: Partial<PublicBlogPostListItem> = {},
): PublicBlogPostListItem {
  return {
    slug: 'speedrun-tips',
    title: 'Speedrun tips',
    excerpt: 'Shave seconds off every lap.',
    featuredImageUrl: 'https://assets.zappyo.test/media/a/w1280.webp',
    featuredImageAltText: 'A kart crossing the line',
    author: { slug: 'sam', name: 'Sam Lee' },
    category: { slug: 'guides', name: 'Guides' },
    readingTimeMinutes: 4,
    publishedAt: '2026-12-01T09:00:00.000Z',
    ...overrides,
  };
}

/** One post as `GET /v1/blog/posts/{slug}` gives it. */
export function blogPost(overrides: Partial<PublicBlogPost> = {}): PublicBlogPost {
  return {
    ...blogPostListItem(),
    contentHtml:
      '<h2>Pick the right kart</h2><p>Light karts turn fast.</p>' +
      '<h3>Tyres &amp; grip</h3><p>Soft tyres grip.</p><h2>Practise</h2><p>Every day.</p>',
    tableOfContents: [
      { level: 2, text: 'Pick the right kart', anchor: 'pick-the-right-kart' },
      { level: 3, text: 'Tyres & grip', anchor: 'tyres-grip' },
      { level: 2, text: 'Practise', anchor: 'practise' },
    ],
    author: { slug: 'sam', name: 'Sam Lee', bio: 'Sam writes the guides.', avatarUrl: null },
    tags: [{ slug: 'racing', name: 'racing' }],
    relatedPosts: [blogPostListItem({ slug: 'drift-guide', title: 'Drift guide' })],
    isIndexable: true,
    updatedAt: '2026-12-01T10:00:00.000Z',
    seo: {
      title: 'Speedrun tips | Zappyo',
      description: 'Shave seconds off every lap.',
      canonicalPath: '/blog/speedrun-tips',
      isIndexable: true,
      ogTitle: 'Speedrun tips',
      ogDescription: 'Shave seconds off every lap.',
      ogImageUrl: null,
      disabledStructuredData: [],
    },
    ...overrides,
  };
}

/** A post as the preview read gives it: any status, maybe never published. */
export function previewBlogPost(overrides: Partial<PreviewBlogPost> = {}): PreviewBlogPost {
  return { ...blogPost(), status: 'DRAFT', publishedAt: null, ...overrides };
}

/** A blog category as `GET /v1/blog/categories` gives it. */
export function blogCategory(overrides: Partial<PublicBlogCategory> = {}): PublicBlogCategory {
  return {
    slug: 'guides',
    name: 'Guides',
    description: 'How to play better.',
    postsCount: 3,
    ...overrides,
  };
}
