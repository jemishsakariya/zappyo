'use client';

import { publicPaths, type AdminPage } from '@zappyo/validation';
import { useQueryClient } from '@tanstack/react-query';
import { History, Lock, Scale, Trash2 } from 'lucide-react';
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

import { pageKeys, useDeletePage, usePage } from '../api/pages.queries';

import { PageForm } from './page-form';
import { PageStatusCard } from './page-status-card';

/** `/pages/new`. */
export function NewPageScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New page"
        description="It starts as a draft. Preview it, then publish it when it is ready."
      />
      <PageForm mode="create" />
    </div>
  );
}

/** Delete, asked first; afterwards the list of pages. */
function DeletePageButton({ page }: { page: AdminPage }): JSX.Element {
  const router = useRouter();
  const remove = useDeletePage();
  return (
    <ConfirmDialog
      title={`Delete "${page.title}"?`}
      description={`/${page.slug} shows “Page not found”, and the page’s revisions and menu links go with it. This cannot be undone.`}
      confirmLabel="Delete page"
      tone="danger"
      trigger={
        <Button variant="danger">
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      }
      onConfirm={async () => {
        await remove.mutateAsync(page.id);
        toast.success(`${page.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        router.push(routes.pages());
      }}
    />
  );
}

/** Why an SEO Manager sees the page read only. */
function ReadOnlyNotice(): JSX.Element {
  return (
    <p className="flex items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
      <Lock aria-hidden="true" className="size-4 shrink-0 text-mute" />
      You can change only the SEO fields of this page: the rest needs the Manage CMS pages
      permission.
    </p>
  );
}

/** The notice of a starter text (P4-BE-12) until an admin says a lawyer has checked it. */
function LegalReviewNotice(): JSX.Element {
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-md border border-warning bg-surf2 px-4 py-3 text-body-sm"
    >
      <Scale aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Template — needs legal review before publishing</p>
        <p>
          This is a starter text, not legal advice. Have a lawyer check it for your site, then tick
          “A lawyer has checked this text” under the form and save.
        </p>
      </div>
    </div>
  );
}

/** The form, the Publishing card and the SEO card of one loaded page. */
function PageEditor({ loaded }: { loaded: AdminPage }): JSX.Element {
  const [page, setPage] = useState(loaded);
  const { webOrigin } = usePanelConfig();
  const queryClient = useQueryClient();
  // An SEO Manager opens it to change its SEO fields; the rest is read only (decision 0025 point 3).
  const mayManage = useCan('pages.manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={page.title}
        description={`/${page.slug}`}
        status={<StatusBadge kind="content" status={page.status} />}
        actions={
          <>
            {page.status === 'PUBLISHED' ? (
              <ViewOnSiteLink href={`${webOrigin}${publicPaths.cmsPage(page.slug)}`} />
            ) : null}
            {mayManage ? (
              <Button asChild variant="soft">
                <Link href={routes.pageRevisions(page.id)}>
                  <History aria-hidden="true" />
                  Revisions
                </Link>
              </Button>
            ) : null}
            {mayManage ? <DeletePageButton page={page} /> : null}
          </>
        }
      />
      {mayManage ? null : <ReadOnlyNotice />}
      {page.needsLegalReview ? <LegalReviewNotice /> : null}
      <PageForm
        mode="edit"
        page={page}
        onSaved={setPage}
        readOnly={!mayManage}
        renderStatus={
          mayManage
            ? (hasUnsavedChanges, reload) => (
                <PageStatusCard
                  page={page}
                  hasUnsavedChanges={hasUnsavedChanges}
                  onChanged={setPage}
                  onStale={reload}
                />
              )
            : undefined
        }
      />
      <SeoFieldsCard
        target="page"
        entityId={page.id}
        isOnWebsite={page.status === 'PUBLISHED'}
        onSaved={() => {
          // The list shows the index switch.
          void queryClient.invalidateQueries({ queryKey: pageKeys.lists() });
        }}
      />
    </div>
  );
}

/** `/pages/[pageId]`: the page editor, filled in. */
export function EditPageScreen({ pageId }: { pageId: string }): JSX.Element {
  const query = usePage(pageId);

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the page">
        <PageHeaderSkeleton />
        <FormSkeleton fields={5} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This page does not exist"
          description="It may have been deleted. Go back to the pages."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this page"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }
  return <PageEditor loaded={query.data} />;
}
