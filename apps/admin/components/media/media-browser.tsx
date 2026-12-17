'use client';

import { ImagePlus, SearchX } from 'lucide-react';
import { useRef, type JSX, type ReactNode } from 'react';

import { Button, EmptyState, Skeleton } from '@zappyo/ui';
import type { AdminMediaAsset, ListMediaQuery } from '@zappyo/validation';

import {
  DataTablePagination,
  DataTableToolbar,
  type DataTableFilter,
  type PageStep,
} from '@/components/data-table';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import type { UrlTableState } from '@/hooks/use-url-table-state';

import { MediaGrid, type MediaGridProps } from './media-grid';
import { useMediaList } from './media.queries';

/*
 * A searchable, filtered, paged media grid with the four states (kyp/adminpanel/conventions.md section 2):
 * loading, failed to load, empty (nothing yet, or nothing matching), and the files. The library keeps its
 * state in the URL; the picker keeps it in the dialog.
 */

export const MEDIA_KIND_FILTER: DataTableFilter = {
  key: 'kind',
  label: 'Type',
  options: [
    { value: 'IMAGE', label: 'Images' },
    { value: 'GIF', label: 'GIFs' },
    { value: 'VIDEO', label: 'Videos' },
  ],
};

export const MEDIA_STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  options: [
    { value: 'READY', label: 'Ready' },
    { value: 'PROCESSING', label: 'Processing' },
    { value: 'FAILED', label: 'Failed' },
  ],
};

export type MediaBrowserProps = Omit<MediaGridProps, 'items'> & {
  state: UrlTableState<ListMediaQuery>;
  /** The query sent; the picker adds `status: READY` to the state's own. */
  params: ListMediaQuery;
  filters: readonly DataTableFilter[];
  /** Shown when the library is empty and nothing narrows it. */
  emptyHint: string;
  emptyAction?: ReactNode;
};

function GridSkeleton(): JSX.Element {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {Array.from({ length: 8 }, (_, index) => (
        <Skeleton key={index} className="aspect-[4/5] rounded-md" />
      ))}
    </div>
  );
}

export function MediaBrowser({
  state,
  params,
  filters,
  emptyHint,
  emptyAction,
  ...grid
}: MediaBrowserProps): JSX.Element {
  const query = useMediaList(params);
  const items: readonly AdminMediaAsset[] = query.data?.data ?? [];
  const pageStep = useRef<PageStep | null>(null);

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the media">
        <GridSkeleton />
      </LoadingRegion>
    );
  } else if (query.isError && query.data === undefined) {
    body = (
      <LoadErrorState
        subject="the media"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (items.length === 0) {
    body = state.isFiltered ? (
      <EmptyState
        icon={<SearchX />}
        title="No media match these filters"
        description="Try other words or filters, or clear them to see everything."
        action={
          <Button variant="soft" size="lg" onClick={state.clearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<ImagePlus />}
        title="No media yet"
        description={emptyHint}
        action={emptyAction}
      />
    );
  } else {
    body = <MediaGrid {...grid} items={items} />;
  }

  const meta = query.data?.meta;
  return (
    <div className="flex flex-col gap-4">
      <DataTableToolbar state={state} searchLabel="Search media" filters={filters} />
      {body}
      {meta === undefined || items.length === 0 ? null : (
        <DataTablePagination
          meta={meta}
          shownRows={items.length}
          handOverRef={pageStep}
          onPage={state.setPage}
          onPageSize={state.setPageSize}
        />
      )}
    </div>
  );
}
