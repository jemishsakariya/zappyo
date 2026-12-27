import { formatDate } from '@zappyo/utilities';
import type { AdminBlogPostSummary } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { NoindexMarker } from '@/features/seo';
import { routes } from '@/lib/routes';

/** The blog posts table's columns: the title links to the editor, with the post's address under it. */
export function blogPostColumns(): DataTableColumn<AdminBlogPostSummary>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      card: 'title',
      sortField: 'title',
      cell: (post) => (
        <div className="flex flex-col items-start">
          <Link
            href={routes.blogPost(post.id)}
            className="font-semibold text-ink no-underline hover:underline"
          >
            {post.title}
          </Link>
          <span className="text-meta text-mute">/blog/{post.slug}</span>
        </div>
      ),
    },
    {
      id: 'author',
      header: 'Author',
      widthClass: 'w-40',
      hideBelow: 'table-1136',
      cell: (post) => post.author?.name ?? '—',
    },
    {
      id: 'category',
      header: 'Category',
      widthClass: 'w-40',
      hideBelow: 'table-864',
      cell: (post) => post.category?.name ?? '—',
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      widthClass: 'w-48',
      cell: (post) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="content" status={post.status} />
          {post.status === 'SCHEDULED' && post.scheduledPublishAt !== null ? (
            <span className="text-meta text-mute">
              <time dateTime={post.scheduledPublishAt}>
                {formatDate(post.scheduledPublishAt, { locale: 'en-GB', timeStyle: 'short' })}
              </time>
            </span>
          ) : null}
          {post.isIndexable ? null : <NoindexMarker />}
        </div>
      ),
    },
    {
      id: 'publishedAt',
      header: 'Published',
      sortField: 'publishedAt',
      firstSort: 'desc',
      widthClass: 'w-36',
      cell: (post) =>
        post.publishedAt === null ? (
          '—'
        ) : (
          <time dateTime={post.publishedAt}>
            {formatDate(post.publishedAt, { locale: 'en-GB' })}
          </time>
        ),
    },
    {
      id: 'updatedAt',
      header: 'Updated',
      sortField: 'updatedAt',
      firstSort: 'desc',
      widthClass: 'w-36',
      hideBelow: 'table-864',
      cell: (post) => (
        <time dateTime={post.updatedAt}>{formatDate(post.updatedAt, { locale: 'en-GB' })}</time>
      ),
    },
  ];
}

/** The bin's columns (P8-AD-11): a post in the bin cannot be opened, so its title is plain text. */
export function blogPostBinColumns(): DataTableColumn<AdminBlogPostSummary>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      card: 'title',
      sortField: 'title',
      cell: (post) => (
        <div className="flex flex-col items-start">
          <span className="font-semibold text-ink">{post.title}</span>
          <span className="text-meta text-mute">/blog/{post.slug}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status when moved',
      card: 'status',
      widthClass: 'w-40',
      cell: (post) => <StatusBadge kind="content" status={post.status} />,
    },
    {
      id: 'deletedAt',
      header: 'Moved to the bin',
      // Moving to the bin sets `updatedAt` too, so the API sorts the bin by it.
      sortField: 'updatedAt',
      firstSort: 'desc',
      widthClass: 'w-40',
      cell: (post) =>
        post.deletedAt === null ? (
          'Not in the bin'
        ) : (
          <time dateTime={post.deletedAt}>{formatDate(post.deletedAt, { locale: 'en-GB' })}</time>
        ),
    },
  ];
}
