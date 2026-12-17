'use client';

import { formatDate } from '@zappyo/utilities';
import type { ContentRevision, ContentRevisionSummary } from '@zappyo/validation';
import type { UseQueryResult } from '@tanstack/react-query';
import { History, RotateCcw } from 'lucide-react';
import { useMemo, useState, type JSX, type RefObject } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableColumn } from '@/components/data-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { StaleUpdateDialog } from '@/components/feedback/stale-update-dialog';
import { FormSection } from '@/components/form';
import { RichTextViewer } from '@/components/rich-text';
import type { UrlTableState } from '@/hooks/use-url-table-state';
import type { ListResult } from '@/services/api-client';
import { isApiError } from '@/services/api-error';

import { RevisionCompare, type ComparedVersion } from './revision-compare';

/** "16 Dec 2026, 14:05". */
function savedAtText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

function revisionColumns(
  currentNumber: number,
  onChoose: (revision: ContentRevisionSummary, opener: HTMLElement) => void,
): DataTableColumn<ContentRevisionSummary>[] {
  return [
    {
      id: 'revisionNumber',
      header: 'Revision',
      card: 'title',
      widthClass: 'w-48',
      cell: (revision) => (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="text-start font-semibold text-ink hover:underline"
            onClick={(event) => {
              onChoose(revision, event.currentTarget);
            }}
          >
            Revision {revision.revisionNumber}
          </button>
          {revision.revisionNumber === currentNumber ? (
            <span className="text-meta text-mute">Current</span>
          ) : null}
        </div>
      ),
    },
    { id: 'title', header: 'Title', cell: (revision) => revision.title },
    {
      id: 'createdAt',
      header: 'Saved',
      widthClass: 'w-48',
      cell: (revision) => (
        <time dateTime={revision.createdAt}>{savedAtText(revision.createdAt)}</time>
      ),
    },
    {
      id: 'createdBy',
      header: 'By',
      hideBelow: 'lg',
      widthClass: 'w-44',
      cell: (revision) => revision.createdBy?.displayName ?? '—',
    },
  ];
}

type View = 'compare' | 'view';

/** The chosen revision: compare it with the current version or read it, and restore it. */
function RevisionPanel({
  itemLabel,
  current,
  currentNumber,
  query,
  onRestore,
}: {
  itemLabel: string;
  current: ComparedVersion;
  currentNumber: number;
  query: UseQueryResult<ContentRevision>;
  onRestore: (revision: ContentRevision) => Promise<void>;
}): JSX.Element {
  const [view, setView] = useState<View>('compare');
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the revision">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="this revision"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  const revision = query.data;
  const isCurrent = revision.revisionNumber === currentNumber;
  return (
    <FormSection
      title={`Revision ${String(revision.revisionNumber)}`}
      description={`Saved ${savedAtText(revision.createdAt)}${
        revision.createdBy === null ? '' : ` by ${revision.createdBy.displayName}`
      }.`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="flex gap-2">
          <Button
            size="sm"
            variant={view === 'compare' ? 'solid' : 'soft'}
            aria-pressed={view === 'compare'}
            onClick={() => {
              setView('compare');
            }}
          >
            Compare with the current version
          </Button>
          <Button
            size="sm"
            variant={view === 'view' ? 'solid' : 'soft'}
            aria-pressed={view === 'view'}
            onClick={() => {
              setView('view');
            }}
          >
            Read this revision
          </Button>
        </div>
        {isCurrent ? (
          <p className="text-body-sm text-mute">This is the current version.</p>
        ) : (
          <ConfirmDialog
            title={`Restore revision ${String(revision.revisionNumber)}?`}
            description={`Its title and text replace the ${itemLabel}’s current ones and are saved as a new revision. The current version stays in the history, so you can go back to it.`}
            confirmLabel="Restore revision"
            trigger={
              <Button variant="accent" size="sm">
                <RotateCcw aria-hidden="true" />
                Restore…
              </Button>
            }
            onConfirm={() => onRestore(revision)}
          />
        )}
      </div>
      {view === 'compare' ? (
        <RevisionCompare
          before={{ title: revision.title, contentHtml: revision.contentHtml }}
          after={current}
          afterLabel="the current version"
        />
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className="text-title-small">{revision.title}</h3>
          <RichTextViewer html={revision.contentHtml} />
        </div>
      )}
    </FormSection>
  );
}

/**
 * The revision history of a page or post (P4-AD-10; kyp/adminpanel/screens.md): every saved version with
 * who saved it and when, newest first; one chosen version to compare with the current one or to read; and
 * restore, asked first, which saves that version as a new revision. A restore refused because someone
 * else saved meanwhile opens the stale-update dialog, which loads the latest version.
 */
export function RevisionHistory({
  itemLabel,
  current,
  currentNumber,
  list,
  state,
  chosen,
  onChoose,
  onRestore,
  onReloadLatest,
  fallbackFocusTo,
}: {
  /** "page" or "post". */
  itemLabel: string;
  current: ComparedVersion;
  /** The number of the current (latest) revision. */
  currentNumber: number;
  list: UseQueryResult<ListResult<ContentRevisionSummary>>;
  state: UrlTableState<unknown>;
  /** The chosen revision's query, or `null` while none is chosen. */
  chosen: UseQueryResult<ContentRevision> | null;
  onChoose: (revisionId: string | null) => void;
  /** Restores the revision; rejects with the API's error. */
  onRestore: (revision: ContentRevision) => Promise<void>;
  /** Loads the latest version of the item and its history, after a stale restore. */
  onReloadLatest: () => Promise<void>;
  fallbackFocusTo?: RefObject<HTMLElement | null>;
}): JSX.Element {
  const [stale, setStale] = useState(false);
  const columns = useMemo(
    () =>
      revisionColumns(currentNumber, (revision) => {
        onChoose(revision.id);
      }),
    [currentNumber, onChoose],
  );

  async function restore(revision: ContentRevision): Promise<void> {
    try {
      await onRestore(revision);
    } catch (error) {
      if (isApiError(error, 'STALE_UPDATE')) {
        setStale(true);
        return;
      }
      throw error;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <DataTable
        label="Revisions"
        subject="the revisions"
        columns={columns}
        query={list}
        state={state}
        getRowId={(revision) => revision.id}
        getRowLabel={(revision) => `Revision ${String(revision.revisionNumber)}`}
        rowActions={(revision) => [
          {
            label: 'Compare and restore',
            onSelect: () => {
              onChoose(revision.id);
            },
          },
        ]}
        emptyIcon={<History />}
        emptyTitle="No revisions yet"
        emptyHint={`Every save of the ${itemLabel} keeps a revision.`}
        {...(fallbackFocusTo === undefined ? {} : { fallbackFocusTo })}
      />
      {chosen === null ? null : (
        <RevisionPanel
          itemLabel={itemLabel}
          current={current}
          currentNumber={currentNumber}
          query={chosen}
          onRestore={restore}
        />
      )}
      <StaleUpdateDialog
        open={stale}
        changes={[]}
        onCopy={() => Promise.resolve()}
        onReload={async () => {
          await onReloadLatest();
          setStale(false);
        }}
      />
    </div>
  );
}
