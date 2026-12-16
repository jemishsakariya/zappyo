import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import type { PublicBlogPost } from '@zappyo/validation';
import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { RichText } from '@/components/rich-text';
import { formatDate } from '@/features/catalog';
import { routes } from '@/lib/routes';

import { readingTimeLabel, wasUpdatedLater } from '../lib/post-text';

import { PostGrid } from './post-card';
import { PostImage } from './post-image';
import { TableOfContents } from './table-of-contents';

/** The post fields the view draws: the public post, or a preview's (which may have no publish date). */
export type BlogPostViewPost = Omit<PublicBlogPost, 'publishedAt' | 'seo' | 'isIndexable'> & {
  publishedAt: string | null;
};

export type BlogPostViewProps = {
  post: BlogPostViewPost;
  breadcrumb: readonly BreadcrumbItem[];
  /** Drawn above the breadcrumb: the preview banner. */
  notice?: ReactNode;
  /** The `blog_post_bottom` slot, drawn under the post's text; the admin's preview has none. */
  adSlot?: ReactNode;
};

/**
 * A blog post (P4-FE-09): breadcrumb, category, title, author, dates and reading time, the featured image,
 * "On this page" beside the text on wide screens (above it on narrow ones), the text, its tags, the author
 * box and up to three related posts. The public route and the admin's preview draw the same view.
 */
export function BlogPostView({
  post,
  breadcrumb,
  notice,
  adSlot = null,
}: BlogPostViewProps): JSX.Element {
  return (
    <article className="flex flex-col gap-6 pb-6">
      {notice}
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <header className="flex max-w-180 flex-col gap-3">
        {post.category === null ? null : (
          <Link
            href={routes.blogCategory(post.category.slug)}
            className="label-mono w-fit text-acc no-underline hover:underline"
          >
            {post.category.name}
          </Link>
        )}
        <h1 className="text-display-list">{post.title}</h1>
        {post.excerpt === '' ? null : <p className="text-body-lg text-mute">{post.excerpt}</p>}
        <PostMeta post={post} />
      </header>
      {post.featuredImageUrl === null ? null : (
        <PostImage
          url={post.featuredImageUrl}
          alt={post.featuredImageAltText}
          sizes="(min-width: 1024px) 960px, 100vw"
          priority
          className="max-w-240 rounded-lg"
        />
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
        <TableOfContents
          entries={post.tableOfContents}
          className="lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:self-start"
        />
        <div className="flex max-w-180 min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <RichText html={post.contentHtml} className="text-body-lg" />
          {post.tags.length === 0 ? null : (
            <ul aria-label="Post tags" className="flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <li
                  key={tag.slug}
                  className="inline-flex h-8 items-center rounded-pill border border-line px-3 text-meta font-semibold"
                >
                  # {tag.name}
                </li>
              ))}
            </ul>
          )}
          {adSlot}
          <AuthorBox author={post.author} />
        </div>
      </div>
      {post.relatedPosts.length === 0 ? null : (
        <section aria-labelledby="related-posts" className="flex flex-col gap-4">
          <h2 id="related-posts" className="text-title-section">
            Related posts
          </h2>
          <PostGrid posts={post.relatedPosts} headingLevel="h3" />
        </section>
      )}
    </article>
  );
}

/** "By Name · 3 March 2026 · Updated 5 March 2026 · 6 min read". */
function PostMeta({ post }: { post: BlogPostViewPost }): JSX.Element {
  const parts: ReactNode[] = [];
  if (post.author !== null) {
    parts.push(<span key="author">By {post.author.name}</span>);
  }
  if (post.publishedAt !== null) {
    parts.push(
      <time key="published" dateTime={post.publishedAt}>
        {formatDate(post.publishedAt)}
      </time>,
    );
  }
  if (wasUpdatedLater(post.publishedAt, post.updatedAt)) {
    parts.push(
      <span key="updated">
        Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time>
      </span>,
    );
  }
  parts.push(<span key="reading">{readingTimeLabel(post.readingTimeMinutes)}</span>);
  return (
    <p className="flex flex-wrap gap-x-2 text-meta text-mute">
      {parts.map((part, index) => (
        <span key={index} className="flex gap-2">
          {index === 0 ? null : <span aria-hidden="true">·</span>}
          {part}
        </span>
      ))}
    </p>
  );
}

/** "About the author": the avatar, the name and the bio; nothing for a post with no author. */
function AuthorBox({ author }: { author: BlogPostViewPost['author'] }): JSX.Element | null {
  if (author === null) {
    return null;
  }
  return (
    <aside aria-label="About the author" className="flex gap-4 rounded-lg bg-surf2 p-4">
      {author.avatarUrl === null ? null : (
        // The name beside the avatar says who it is, so the image's text is empty.
        <PostImage
          url={author.avatarUrl}
          alt=""
          sizes="56px"
          className="aspect-square size-14 shrink-0 rounded-full"
        />
      )}
      <div className="flex flex-col gap-1">
        <p className="text-title-small">{author.name}</p>
        {author.bio === '' ? null : <p className="text-body-sm text-mute">{author.bio}</p>}
      </div>
    </aside>
  );
}
