'use client';

import { ListBlogPostsQuerySchema, type AdminBlogPostSummary } from '@zappyo/validation';
import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { CONTENT_BIN_TOASTS, restoreConfirm } from '@/lib/content-bin';
import { routes } from '@/lib/routes';

import { useBlogPosts, useRestoreBlogPost } from '../api/blog-posts.queries';
import { blogPostBinColumns } from './blog-posts.columns';

const COLUMNS = blogPostBinColumns();

/**
 * `/blog/posts/trash` (P8-AD-11; kyp/adminpanel/screens.md): the blog posts in the bin, searched, sorted and
 * paged by the API. **Restore** asks first, as the post comes back as a draft; a slug another post took
 * meanwhile stays in the dialog with the API's words. The page needs `blog.manage`, which also deletes posts.
 */
export function BlogPostsBinScreen(): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  const state = useUrlTableState(ListBlogPostsQuerySchema);
  const query = useBlogPosts({ ...state.params, deleted: 'only' });
  const restore = useRestoreBlogPost();

  function rowActions(post: AdminBlogPostSummary): RowAction[] {
    return [
      {
        label: 'Restore',
        confirm: restoreConfirm('post', post.title),
        onSelect: async () => {
          await restore.mutateAsync(post.id);
          toast.success(CONTENT_BIN_TOASTS.restored(post.title));
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bin"
        headingRef={heading}
        description="Blog posts moved to the bin. Restore one to bring it back as a draft."
        actions={
          <Button asChild variant="soft">
            <Link href={routes.blogPosts()}>
              <ArrowLeft aria-hidden="true" />
              Back to the blog posts
            </Link>
          </Button>
        }
      />
      <DataTable
        label="Blog posts in the bin"
        subject="the blog posts in the bin"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(post) => post.id}
        getRowLabel={(post) => post.title}
        searchLabel="Search by title or slug"
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Trash2 />}
        emptyTitle="The bin is empty"
        emptyHint="Blog posts moved to the bin wait here until they are restored."
      />
    </div>
  );
}
