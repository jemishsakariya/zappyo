'use client';

import { ListContentRevisionsQuerySchema, type AdminBlogPost } from '@zappyo/validation';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { RevisionHistory } from '@/components/revisions';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { savedMessageFor } from '@/lib/public-site';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import {
  useBlogPost,
  useBlogPostRevision,
  useBlogPostRevisions,
  useFetchLatestBlogPost,
  useRestoreBlogPostRevision,
} from '../api/blog-posts.queries';

import { MissingPost } from './post-editor-screen';

/** The history of one loaded post. */
function PostRevisions({ post }: { post: AdminBlogPost }): JSX.Element {
  const state = useUrlTableState(ListContentRevisionsQuerySchema);
  const list = useBlogPostRevisions(post.id, state.params);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = useBlogPostRevision(post.id, chosenId);
  const restore = useRestoreBlogPostRevision();
  const fetchLatest = useFetchLatestBlogPost();
  const heading = useRef<HTMLHeadingElement>(null);
  const choose = useCallback((revisionId: string | null) => {
    setChosenId(revisionId);
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Revisions"
        headingRef={heading}
        description={`Every saved version of “${post.title}”, newest first. The current one is revision ${String(post.revisionNumber)}.`}
        actions={
          <Button asChild variant="soft">
            <Link href={routes.blogPost(post.id)}>
              <ArrowLeft aria-hidden="true" />
              Back to the editor
            </Link>
          </Button>
        }
      />
      <RevisionHistory
        itemLabel="post"
        current={{ title: post.title, contentHtml: post.contentHtml }}
        currentNumber={post.revisionNumber}
        list={list}
        state={state}
        chosen={chosenId === null ? null : chosen}
        onChoose={choose}
        fallbackFocusTo={heading}
        onRestore={async (revision) => {
          const saved = await restore.mutateAsync({ post, revisionId: revision.id });
          setChosenId(null);
          toast.success(
            savedMessageFor(
              `Revision ${String(revision.revisionNumber)} restored as revision ${String(saved.revisionNumber)}`,
              saved.status === 'PUBLISHED',
            ),
          );
        }}
        onReloadLatest={async () => {
          await fetchLatest(post.id);
          await list.refetch();
        }}
      />
    </div>
  );
}

/** `/blog/posts/[postId]/revisions` (P4-AD-12, through P4-AD-10): to compare and restore. */
export function BlogPostRevisionsScreen({ postId }: { postId: string }): JSX.Element {
  const query = useBlogPost(postId);
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the revisions">
        <PageHeaderSkeleton />
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return <MissingPost />;
    }
    return (
      <LoadErrorState
        subject="this post"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }
  return <PostRevisions post={query.data} />;
}
