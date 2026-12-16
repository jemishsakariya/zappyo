import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import type { PublicBlogCategory, PublicBlogPostListItem } from '@zappyo/validation';
import { Breadcrumb, Button, Chip, EmptyState, Pagination, type BreadcrumbItem } from '@zappyo/ui';

import { isBeyondLastPage, ListBanner } from '@/features/catalog';
import { routes } from '@/lib/routes';

import { PostGrid } from './post-card';

export type BlogListPageProps = {
  breadcrumb: readonly BreadcrumbItem[];
  title: string;
  description: string;
  /** The blog categories with posts, as links; the current one is marked. */
  categories: readonly PublicBlogCategory[];
  /** The category this list shows; `null` on `/blog`. */
  currentCategory: string | null;
  posts: readonly PublicBlogPostListItem[];
  pagination: { currentPage: number; totalPages: number; hrefForPage: (page: number) => string };
  /** The `blog_list_infeed` slot, drawn under the post cards when there are posts. */
  adSlot?: ReactNode;
};

/**
 * `/blog` and `/blog/category/{slug}` (P4-FE-09): the breadcrumb, the banner, the category links, the post
 * cards (newest first) or the empty state, the ad slot under the cards, and the page links. A page past the last is a 404.
 */
export function BlogListPage({
  breadcrumb,
  title,
  description,
  categories,
  currentCategory,
  posts,
  pagination,
  adSlot = null,
}: BlogListPageProps): JSX.Element {
  if (isBeyondLastPage(pagination.currentPage, pagination.totalPages)) {
    notFound();
  }
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <ListBanner title={title} description={description} hue={null} />
      {categories.length === 0 ? null : (
        <nav aria-label="Blog categories">
          <ul className="flex flex-wrap gap-2">
            <li>
              <CategoryLink href={routes.blog()} isCurrent={currentCategory === null}>
                All posts
              </CategoryLink>
            </li>
            {categories.map((category) => (
              <li key={category.slug}>
                <CategoryLink
                  href={routes.blogCategory(category.slug)}
                  isCurrent={currentCategory === category.slug}
                >
                  {category.name}
                </CategoryLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {posts.length === 0 ? (
        <EmptyState
          title="No posts yet"
          description="New posts arrive often. Play a game in the meantime."
          action={
            <Button asChild variant="accent" size="lg">
              <Link href={routes.games()}>Browse all games</Link>
            </Button>
          }
        />
      ) : (
        <PostGrid posts={posts} priorityFirst />
      )}
      {posts.length === 0 ? null : adSlot}
      <Pagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        hrefForPage={pagination.hrefForPage}
        linkComponent={Link}
      />
    </div>
  );
}

/** A category chip; the current one is filled and says so to screen readers. */
function CategoryLink({
  href,
  isCurrent,
  children,
}: {
  href: string;
  isCurrent: boolean;
  children: string;
}): JSX.Element {
  if (isCurrent) {
    return (
      <span
        aria-current="page"
        className="inline-flex h-8.5 items-center rounded-pill border border-ink bg-ink px-3.5 text-meta font-semibold text-bg"
      >
        {children}
      </span>
    );
  }
  return (
    <Chip href={href} linkComponent={Link}>
      {children}
    </Chip>
  );
}
