'use client';

import { ListPageRevisionsQuerySchema, type AdminPage } from '@zappyo/validation';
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
  useFetchLatestPage,
  usePage,
  usePageRevision,
  usePageRevisions,
  useRestorePageRevision,
} from '../api/pages.queries';

/** The history of one loaded page. */
function PageRevisions({ page }: { page: AdminPage }): JSX.Element {
  const state = useUrlTableState(ListPageRevisionsQuerySchema);
  const list = usePageRevisions(page.id, state.params);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = usePageRevision(page.id, chosenId);
  const restore = useRestorePageRevision();
  const fetchLatest = useFetchLatestPage();
  const heading = useRef<HTMLHeadingElement>(null);
  const choose = useCallback((revisionId: string | null) => {
    setChosenId(revisionId);
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Revisions"
        headingRef={heading}
        description={`Every saved version of “${page.title}”, newest first. The current one is revision ${String(page.revisionNumber)}.`}
        actions={
          <Button asChild variant="soft">
            <Link href={routes.page(page.id)}>
              <ArrowLeft aria-hidden="true" />
              Back to the editor
            </Link>
          </Button>
        }
      />
      <RevisionHistory
        itemLabel="page"
        current={{ title: page.title, contentHtml: page.contentHtml }}
        currentNumber={page.revisionNumber}
        list={list}
        state={state}
        chosen={chosenId === null ? null : chosen}
        onChoose={choose}
        fallbackFocusTo={heading}
        onRestore={async (revision) => {
          const saved = await restore.mutateAsync({ page, revisionId: revision.id });
          setChosenId(null);
          toast.success(
            savedMessageFor(
              `Revision ${String(revision.revisionNumber)} restored as revision ${String(saved.revisionNumber)}`,
              saved.status === 'PUBLISHED',
            ),
          );
        }}
        onReloadLatest={async () => {
          await fetchLatest(page.id);
          await list.refetch();
        }}
      />
    </div>
  );
}

/** `/pages/[pageId]/revisions` (P4-AD-10): the page's saved versions, to compare and restore. */
export function PageRevisionsScreen({ pageId }: { pageId: string }): JSX.Element {
  const query = usePage(pageId);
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
  return <PageRevisions page={query.data} />;
}
