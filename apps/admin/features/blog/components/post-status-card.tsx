'use client';

import { formatDate } from '@zappyo/utilities';
import { publicPaths, type AdminBlogPost } from '@zappyo/validation';
import { useId, useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { PreviewButton } from '@/components/feedback/preview-button';
import { ScheduleDialog } from '@/components/feedback/schedule-dialog';
import { toast } from '@/components/feedback/toast-store';
import { FormSection } from '@/components/form';
import { usePanelConfig } from '@/components/providers/panel-config';
import { useFocusKeptIn } from '@/hooks/use-focus-kept-in';
import {
  contentActionLabel,
  offeredContentActions,
  type ContentAction,
} from '@/lib/content-actions';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { ApiError, isApiError } from '@/services/api-error';

import {
  useBlogPostPreviewToken,
  useBlogPostStatus,
  type BlogPostStatusRequest,
} from '../api/blog-posts.queries';
import { missingForPublish } from '../lib/post-form';

/** "18 Dec 2026, 09:00". */
function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/** Where the post stands, in a sentence. */
export function postStatusText(post: AdminBlogPost): string {
  switch (post.status) {
    case 'DRAFT':
      return 'A draft: only admins see it.';
    case 'SCHEDULED':
      return post.scheduledPublishAt === null
        ? 'Scheduled. Until then only admins see it.'
        : `Scheduled for ${timeText(post.scheduledPublishAt)}. Until then only admins see it.`;
    case 'PUBLISHED':
      return `Live at ${publicPaths.blogPost(post.slug)}.`;
    case 'UNPUBLISHED':
      return 'Taken off the website: visitors get “Page not found”.';
  }
}

/** "To publish, add an author and a featured image, then save." */
export function publishNeedsText(missing: readonly string[]): string {
  return `To publish, add ${missing.join(' and ')}, then save.`;
}

/** The success toast of an action. */
function doneMessage(saved: AdminBlogPost, action: ContentAction): string {
  if (action === 'publish') {
    return `Post published. ${WEBSITE_UPDATE_NOTE}`;
  }
  if (action === 'schedule') {
    return saved.scheduledPublishAt === null
      ? 'Post scheduled.'
      : `Post scheduled for ${timeText(saved.scheduledPublishAt)}.`;
  }
  return `Post unpublished. ${WEBSITE_UPDATE_NOTE}`;
}

/**
 * The post editor's "Publishing" card (P4-AD-12): where the post stands, Preview, and the status actions
 * its status allows, each asked first. They act on the saved version, so they wait while the form has
 * unsaved changes. Publish and Schedule also wait until the saved post has an author and a featured image.
 */
export function PostStatusCard({
  post,
  hasUnsavedChanges,
  onChanged,
  onStale,
}: {
  post: AdminBlogPost;
  hasUnsavedChanges: boolean;
  /** After an action: the post as the API now has it. */
  onChanged: (post: AdminBlogPost) => void;
  /** After a refusal because someone else saved meanwhile: load the latest version. */
  onStale: () => Promise<void>;
}): JSX.Element {
  const status = useBlogPostStatus();
  const token = useBlogPostPreviewToken();
  const { webOrigin } = usePanelConfig();
  const waitId = useId();
  const needsId = useId();
  const missing = missingForPublish(post);
  // Publish turns into Unpublish: focus moves to the actions, not to the page.
  const group = useRef<HTMLDivElement>(null);
  useFocusKeptIn(group, offeredContentActions(post.status).join(' '));

  async function run(action: ContentAction, request: BlogPostStatusRequest): Promise<void> {
    try {
      const saved = await status.mutateAsync({ post, request });
      onChanged(saved);
      toast.success(doneMessage(saved, action));
    } catch (error) {
      if (isApiError(error, 'STALE_UPDATE')) {
        await onStale();
        throw new ApiError({
          status: error.status,
          code: error.code,
          requestId: error.requestId,
          message:
            'Someone else changed this post meanwhile. The editor now shows their version: check it and try again.',
        });
      }
      throw error;
    }
  }

  function trigger(action: ContentAction): JSX.Element {
    // Unpublishing needs nothing; going live needs the author and the image.
    const lacking = action !== 'unpublish' && missing.length > 0;
    const describedBy = [hasUnsavedChanges ? waitId : null, lacking ? needsId : null]
      .filter((id) => id !== null)
      .join(' ');
    return (
      <Button
        variant={action === 'publish' ? 'solid' : 'soft'}
        disabled={hasUnsavedChanges || lacking}
        aria-describedby={describedBy === '' ? undefined : describedBy}
      >
        {contentActionLabel(action, post.status)}
      </Button>
    );
  }

  return (
    <FormSection title="Publishing" description={postStatusText(post)}>
      <div ref={group} role="group" aria-label="Status actions" className="flex flex-wrap gap-2">
        <PreviewButton
          disabled={hasUnsavedChanges}
          previewUrl={async () => {
            const issued = await token.mutateAsync(post.id);
            return `${webOrigin}${publicPaths.previewBlogPost(post.id)}?token=${encodeURIComponent(issued.token)}`;
          }}
        />
        {offeredContentActions(post.status).map((action) => {
          if (action === 'schedule') {
            return (
              <ScheduleDialog
                key={action}
                itemTitle={post.title}
                scheduledAt={post.scheduledPublishAt}
                trigger={trigger(action)}
                description="It is published automatically at this time. Until then it stays off the website."
                onSchedule={(publishAt) => run(action, { action, publishAt })}
              />
            );
          }
          if (action === 'publish') {
            return (
              <ConfirmDialog
                key={action}
                title={`Publish '${post.title}'?`}
                description={`It goes live at ${publicPaths.blogPost(post.slug)} at once and is listed on the blog.`}
                confirmLabel="Publish post"
                trigger={trigger(action)}
                onConfirm={() => run(action, { action })}
              />
            );
          }
          return (
            <ConfirmDialog
              key={action}
              title={`Unpublish '${post.title}'?`}
              description={
                post.status === 'SCHEDULED'
                  ? 'Its scheduled publish is cancelled and it stays off the website. You can publish it again later.'
                  : `Visitors get “Page not found” at ${publicPaths.blogPost(post.slug)}, and the blog stops listing it. You can publish it again later.`
              }
              confirmLabel="Unpublish post"
              tone="danger"
              trigger={trigger(action)}
              onConfirm={() => run(action, { action })}
            />
          );
        })}
      </div>
      {missing.length > 0 && post.status !== 'PUBLISHED' ? (
        <p id={needsId} className="text-meta text-warning">
          {publishNeedsText(missing)}
        </p>
      ) : null}
      {hasUnsavedChanges ? (
        <p id={waitId} className="text-meta text-mute">
          Save your changes first: Preview and the status actions use the saved version.
        </p>
      ) : null}
    </FormSection>
  );
}
