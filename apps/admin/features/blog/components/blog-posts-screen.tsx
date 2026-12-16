'use client';

import {
  CONTENT_STATUSES,
  ListBlogPostsQuerySchema,
  type AdminBlogPostSummary,
} from '@zappyo/validation';
import { Newspaper, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableFilter, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import { useBlogPosts, useDeleteBlogPost } from '../api/blog-posts.queries';
import { useBlogAuthorChoices, useBlogCategoryChoices } from '../api/blog-taxonomy.queries';

import { blogPostColumns } from './blog-posts.columns';

const COLUMNS = blogPostColumns();

const STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  options: CONTENT_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.content[status].label,
  })),
};

/** The link to the empty editor, in the page header and in the empty state. */
function NewPostLink({ size }: { size?: 'lg' }): JSX.Element {
  return (
    <Button asChild variant="accent" size={size}>
      <Link href={routes.newBlogPost()}>
        <Plus aria-hidden="true" />
        New post
      </Link>
    </Button>
  );
}

/**
 * The category and author filters, with the choices the API returned. Until they load (or if they
 * fail) each filter offers no choices; the table itself still works.
 */
function useChoiceFilters(): DataTableFilter[] {
  const categories = useBlogCategoryChoices();
  const authors = useBlogAuthorChoices();
  return [
    {
      key: 'blogCategoryId',
      label: 'Category',
      options: (categories.data?.data ?? []).map((category) => ({
        value: category.id,
        label: category.name,
      })),
    },
    {
      key: 'authorId',
      label: 'Author',
      options: (authors.data?.data ?? []).map((author) => ({
        value: author.id,
        label: author.name,
      })),
    },
  ];
}

/**
 * `/blog/posts` (P4-AD-11; kyp/adminpanel/screens.md): the blog posts with their author, category,
 * status and publish date, searched, filtered and paged on the server.
 */
export function BlogPostsScreen(): JSX.Element {
  const state = useUrlTableState(ListBlogPostsQuerySchema);
  const query = useBlogPosts(state.params);
  const choiceFilters = useChoiceFilters();
  const remove = useDeleteBlogPost();
  // Focus goes to the heading after a delete, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);

  function rowActions(post: AdminBlogPostSummary): RowAction[] {
    return [
      { label: 'Edit', href: routes.blogPost(post.id) },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete "${post.title}"?`,
          description: `/blog/${post.slug} shows “Page not found”, and the post’s revisions go with it. Other posts stop listing it as related. This cannot be undone.`,
          confirmLabel: 'Delete post',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(post.id);
          toast.success(`${post.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Blog posts"
        headingRef={heading}
        description="Articles for the blog, each with an author, a category and tags. Draft, preview, then publish now or at a set time."
        actions={<NewPostLink />}
      />
      <DataTable
        label="Blog posts"
        subject="the blog posts"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(post) => post.id}
        getRowLabel={(post) => post.title}
        searchLabel="Search by title or slug"
        filters={[STATUS_FILTER, ...choiceFilters]}
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Newspaper />}
        emptyTitle="No blog posts yet"
        emptyHint="A post lives at /blog and its own address, with an author, a category and a featured image. Write the first one."
        emptyAction={<NewPostLink size="lg" />}
      />
    </div>
  );
}
