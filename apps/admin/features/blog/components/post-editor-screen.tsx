'use client';

import { publicPaths, type AdminBlogPost } from '@zappyo/validation';
import { useQueryClient } from '@tanstack/react-query';
import { History, Lock, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { ViewOnSiteLink } from '@/components/layout/view-on-site-link';
import { usePanelConfig } from '@/components/providers/panel-config';
import { StatusBadge } from '@/components/status-badge';
import { SeoFieldsCard } from '@/features/seo';
import { useCan } from '@/hooks/use-can';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { blogPostKeys, useBlogPost, useDeleteBlogPost } from '../api/blog-posts.queries';

import { PostFactsCard } from './post-facts-card';
import { PostForm } from './post-form';
import { PostStatusCard } from './post-status-card';

/** `/blog/posts/new`. */
export function NewBlogPostScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New post"
        description="It starts as a draft. Preview it, then publish it when it is ready."
      />
      <PostForm mode="create" />
    </div>
  );
}

/** Delete, asked first; afterwards the list of posts. */
function DeletePostButton({ post }: { post: AdminBlogPost }): JSX.Element {
  const router = useRouter();
  const remove = useDeleteBlogPost();
  return (
    <ConfirmDialog
      title={`Delete "${post.title}"?`}
      description={`${publicPaths.blogPost(post.slug)} shows “Page not found”, and the post’s revisions go with it. Other posts stop listing it as related. This cannot be undone.`}
      confirmLabel="Delete post"
      tone="danger"
      trigger={
        <Button variant="danger">
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      }
      onConfirm={async () => {
        await remove.mutateAsync(post.id);
        toast.success(`${post.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        router.push(routes.blogPosts());
      }}
    />
  );
}

/** Why an SEO Manager sees the post read only. */
function ReadOnlyNotice(): JSX.Element {
  return (
    <p className="flex items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
      <Lock aria-hidden="true" className="size-4 shrink-0 text-mute" />
      You can change only the SEO fields of this post: the rest needs the Manage blog posts
      permission.
    </p>
  );
}

/** The form, the Publishing card, the calculated facts and the SEO card of one loaded post. */
function PostEditor({ loaded }: { loaded: AdminBlogPost }): JSX.Element {
  const [post, setPost] = useState(loaded);
  const { webOrigin } = usePanelConfig();
  const queryClient = useQueryClient();
  // An SEO Manager opens it to change its SEO fields; the rest is read only (decision 0025 point 3).
  const mayManage = useCan('blog.manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={post.title}
        description={publicPaths.blogPost(post.slug)}
        status={<StatusBadge kind="content" status={post.status} />}
        actions={
          <>
            {post.status === 'PUBLISHED' ? (
              <ViewOnSiteLink href={`${webOrigin}${publicPaths.blogPost(post.slug)}`} />
            ) : null}
            {mayManage ? (
              <Button asChild variant="soft">
                <Link href={routes.blogPostRevisions(post.id)}>
                  <History aria-hidden="true" />
                  Revisions
                </Link>
              </Button>
            ) : null}
            {mayManage ? <DeletePostButton post={post} /> : null}
          </>
        }
      />
      {mayManage ? null : <ReadOnlyNotice />}
      <PostForm
        mode="edit"
        post={post}
        onSaved={setPost}
        readOnly={!mayManage}
        renderStatus={
          mayManage
            ? (hasUnsavedChanges, reload) => (
                <PostStatusCard
                  post={post}
                  hasUnsavedChanges={hasUnsavedChanges}
                  onChanged={setPost}
                  onStale={reload}
                />
              )
            : undefined
        }
      />
      <PostFactsCard post={post} />
      <SeoFieldsCard
        target="blog-post"
        entityId={post.id}
        isOnWebsite={post.status === 'PUBLISHED'}
        onSaved={() => {
          // The list shows the index switch.
          void queryClient.invalidateQueries({ queryKey: blogPostKeys.lists() });
        }}
      />
    </div>
  );
}

/** "This post does not exist", for a missing post or a malformed id in the address. */
export function MissingPost(): JSX.Element {
  return (
    <PageHeader
      title="This post does not exist"
      description="It may have been deleted. Go back to the blog posts."
    />
  );
}

/** `/blog/posts/[postId]`: the post editor, filled in. */
export function EditBlogPostScreen({ postId }: { postId: string }): JSX.Element {
  const query = useBlogPost(postId);

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the post">
        <PageHeaderSkeleton />
        <FormSkeleton fields={6} />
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
  return <PostEditor loaded={query.data} />;
}
