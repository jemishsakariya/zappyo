import Link from 'next/link';
import type { JSX } from 'react';

import type { PublicBlogPostListItem } from '@zappyo/validation';

import { formatDate } from '@/features/catalog';
import { routes } from '@/lib/routes';

import { readingTimeLabel } from '../lib/post-text';

import { PostImage } from './post-image';

export type PostCardProps = {
  post: PublicBlogPostListItem;
  /** The heading level of the card's title: `h2` on a list page, `h3` under a section heading. */
  headingLevel?: 'h2' | 'h3';
  priority?: boolean;
};

/**
 * A post on a list: the featured image, the category, the title (the link, stretched over the card), the
 * excerpt, the date and the reading time.
 */
export function PostCard({
  post,
  headingLevel = 'h2',
  priority = false,
}: PostCardProps): JSX.Element {
  const Heading = headingLevel;
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surf transition-colors hover:border-ink">
      <PostImage
        url={post.featuredImageUrl}
        alt=""
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        priority={priority}
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        {post.category === null ? null : (
          <p className="label-mono text-mute">{post.category.name}</p>
        )}
        <Heading className="text-title-card">
          <Link
            href={routes.blogPost(post.slug)}
            className="text-ink no-underline after:absolute after:inset-0"
          >
            {post.title}
          </Link>
        </Heading>
        {post.excerpt === '' ? null : <p className="text-body-sm text-mute">{post.excerpt}</p>}
        <p className="mt-auto text-meta text-mute">
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          <span aria-hidden="true"> · </span>
          {readingTimeLabel(post.readingTimeMinutes)}
        </p>
      </div>
    </article>
  );
}

export type PostGridProps = {
  posts: readonly PublicBlogPostListItem[];
  headingLevel?: 'h2' | 'h3';
  /** Load the first card's image at once: it is the largest paint of a list page. */
  priorityFirst?: boolean;
};

/** Post cards in one, two or three columns. */
export function PostGrid({
  posts,
  headingLevel = 'h2',
  priorityFirst = false,
}: PostGridProps): JSX.Element {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post, index) => (
        <li key={post.slug}>
          <PostCard
            post={post}
            headingLevel={headingLevel}
            priority={priorityFirst && index === 0}
          />
        </li>
      ))}
    </ul>
  );
}
