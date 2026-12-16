import type { BreadcrumbItem } from '@zappyo/ui';
import type { PublicBlogPost } from '@zappyo/validation';

import { routes } from '@/lib/routes';

/** "6 min read": the reading time the API worked out when the post was saved (never recounted here). */
export function readingTimeLabel(minutes: number): string {
  return `${String(minutes)} min read`;
}

/** Home → Blog → the post's category (when it has one) → the post. */
export function postBreadcrumb(post: Pick<PublicBlogPost, 'title' | 'category'>): BreadcrumbItem[] {
  return [
    { label: 'Home', href: routes.home() },
    { label: 'Blog', href: routes.blog() },
    ...(post.category === null
      ? []
      : [{ label: post.category.name, href: routes.blogCategory(post.category.slug) }]),
    { label: post.title },
  ];
}

/** Home → Blog → the category. */
export function blogCategoryBreadcrumb(category: { name: string }): BreadcrumbItem[] {
  return [
    { label: 'Home', href: routes.home() },
    { label: 'Blog', href: routes.blog() },
    { label: category.name },
  ];
}

/** Whether the post was changed on a later day than it was published: then both dates are shown. */
export function wasUpdatedLater(publishedAt: string | null, updatedAt: string): boolean {
  return publishedAt !== null && updatedAt.slice(0, 10) > publishedAt.slice(0, 10);
}
