'use client';

import { formatDate } from '@zappyo/utilities';
import { publicPaths, type AdminPage } from '@zappyo/validation';
import { Scale } from 'lucide-react';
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

import { usePagePreviewToken, usePageStatus, type PageStatusRequest } from '../api/pages.queries';

/** "18 Dec 2026, 09:00". */
function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/** Where the page stands, in a sentence. */
export function pageStatusText(page: AdminPage): string {
  switch (page.status) {
    case 'DRAFT':
      return 'A draft: only admins see it.';
    case 'SCHEDULED':
      return page.scheduledPublishAt === null
        ? 'Scheduled. Until then only admins see it.'
        : `Scheduled for ${timeText(page.scheduledPublishAt)}. Until then only admins see it.`;
    case 'PUBLISHED':
      return `Live at /${page.slug}.`;
    case 'UNPUBLISHED':
      return 'Taken off the website: visitors get “Page not found”.';
  }
}

/** The warning shown before a page awaiting legal review goes live. */
function LegalReviewWarning(): JSX.Element {
  return (
    <p className="flex items-start gap-2 rounded-md border border-warning bg-surf2 px-3 py-2 text-body-sm">
      <Scale aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      This page is a starter text still marked “Needs legal review”. Go on only if a lawyer has
      checked it.
    </p>
  );
}

/** The success toast of an action. */
function doneMessage(saved: AdminPage, action: ContentAction): string {
  if (action === 'publish') {
    return `Page published. ${WEBSITE_UPDATE_NOTE}`;
  }
  if (action === 'schedule') {
    return saved.scheduledPublishAt === null
      ? 'Page scheduled.'
      : `Page scheduled for ${timeText(saved.scheduledPublishAt)}.`;
  }
  return `Page unpublished. ${WEBSITE_UPDATE_NOTE}`;
}

/**
 * The page editor's "Publishing" card (P4-AD-09): where the page stands, Preview, and the status actions
 * its status allows, each asked first. They act on the saved version, so they wait while the form has
 * unsaved changes. A page awaiting legal review is published or scheduled only after a warning, which
 * sends `confirmLegalReviewPending`.
 */
export function PageStatusCard({
  page,
  hasUnsavedChanges,
  onChanged,
  onStale,
}: {
  page: AdminPage;
  hasUnsavedChanges: boolean;
  /** After an action: the page as the API now has it. */
  onChanged: (page: AdminPage) => void;
  /** After a refusal because someone else saved meanwhile: load the latest version. */
  onStale: () => Promise<void>;
}): JSX.Element {
  const status = usePageStatus();
  const token = usePagePreviewToken();
  const { webOrigin } = usePanelConfig();
  const waitId = useId();
  const confirmLegal = page.needsLegalReview;
  // Publish turns into Unpublish: focus moves to the actions, not to the page.
  const group = useRef<HTMLDivElement>(null);
  useFocusKeptIn(group, offeredContentActions(page.status).join(' '));

  async function run(action: ContentAction, request: PageStatusRequest): Promise<void> {
    try {
      const saved = await status.mutateAsync({ page, request });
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
            'Someone else changed this page meanwhile. The editor now shows their version: check it and try again.',
        });
      }
      throw error;
    }
  }

  function trigger(action: ContentAction): JSX.Element {
    return (
      <Button
        variant={action === 'publish' ? 'solid' : 'soft'}
        disabled={hasUnsavedChanges}
        aria-describedby={hasUnsavedChanges ? waitId : undefined}
      >
        {contentActionLabel(action, page.status)}
      </Button>
    );
  }

  return (
    <FormSection title="Publishing" description={pageStatusText(page)}>
      <div ref={group} role="group" aria-label="Status actions" className="flex flex-wrap gap-2">
        <PreviewButton
          disabled={hasUnsavedChanges}
          previewUrl={async () => {
            const issued = await token.mutateAsync(page.id);
            return `${webOrigin}${publicPaths.previewPage(page.id)}?token=${encodeURIComponent(issued.token)}`;
          }}
        />
        {offeredContentActions(page.status).map((action) => {
          if (action === 'schedule') {
            return (
              <ScheduleDialog
                key={action}
                itemTitle={page.title}
                scheduledAt={page.scheduledPublishAt}
                trigger={trigger(action)}
                description="It is published automatically at this time. Until then it stays off the website."
                notice={confirmLegal ? <LegalReviewWarning /> : null}
                onSchedule={(publishAt) =>
                  run(action, {
                    action,
                    publishAt,
                    confirmLegalReviewPending: confirmLegal,
                  })
                }
              />
            );
          }
          if (action === 'publish') {
            return (
              <ConfirmDialog
                key={action}
                title={`Publish '${page.title}'?`}
                description={`It goes live at /${page.slug} at once, and the menus that may list it show it.`}
                confirmLabel={confirmLegal ? 'Publish page anyway' : 'Publish page'}
                trigger={trigger(action)}
                onConfirm={() => run(action, { action, confirmLegalReviewPending: confirmLegal })}
              >
                {confirmLegal ? <LegalReviewWarning /> : null}
              </ConfirmDialog>
            );
          }
          return (
            <ConfirmDialog
              key={action}
              title={`Unpublish '${page.title}'?`}
              description={
                page.status === 'SCHEDULED'
                  ? 'Its scheduled publish is cancelled and it stays off the website. You can publish it again later.'
                  : `Visitors get “Page not found” at /${page.slug}, and the menus stop listing it. You can publish it again later.`
              }
              confirmLabel="Unpublish page"
              tone="danger"
              trigger={trigger(action)}
              onConfirm={() => run(action, { action })}
            />
          );
        })}
      </div>
      {hasUnsavedChanges ? (
        <p id={waitId} className="text-meta text-mute">
          Save your changes first: Preview and the status actions use the saved version.
        </p>
      ) : null}
    </FormSection>
  );
}
