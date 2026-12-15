'use client';

import {
  COLLECTION_STATUSES,
  ListCollectionsQuerySchema,
  type AdminCollectionSummary,
} from '@zappyo/validation';
import { Library, Plus } from 'lucide-react';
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

import { useCollections, useDeleteCollection } from '../api/collections.queries';

import { collectionColumns } from './collections.columns';

const COLUMNS = collectionColumns();

const STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Visibility',
  options: COLLECTION_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.content[status].label,
  })),
};

/** The link to the empty form, in the page header and in the empty state. */
function NewCollectionLink({ size }: { size?: 'lg' }): JSX.Element {
  return (
    <Button asChild variant="accent" size={size}>
      <Link href={routes.newCollection()}>
        <Plus aria-hidden="true" />
        New collection
      </Link>
    </Button>
  );
}

/**
 * `/collections` (P3-AD-04; kyp/adminpanel/screens.md): every collection with its address, visibility,
 * number of games and last change, searched, filtered and paged on the server.
 */
export function CollectionsScreen(): JSX.Element {
  const state = useUrlTableState(ListCollectionsQuerySchema);
  const query = useCollections(state.params);
  const remove = useDeleteCollection();
  // Focus goes to the heading after a delete, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);

  function rowActions(collection: AdminCollectionSummary): RowAction[] {
    return [
      { label: 'Edit', href: routes.collection(collection.id) },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete "${collection.title}"?`,
          description:
            'The list and its page on the website go. The games stay. This cannot be undone.',
          confirmLabel: 'Delete collection',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(collection.id);
          toast.success(`${collection.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Collections"
        headingRef={heading}
        description="Hand-picked lists of games. A published collection has its own page on the website and can be a homepage row."
        actions={<NewCollectionLink />}
      />
      <DataTable
        label="Collections"
        subject="the collections"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(collection) => collection.id}
        getRowLabel={(collection) => collection.title}
        searchLabel="Search by title or slug"
        filters={[STATUS_FILTER]}
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Library />}
        emptyTitle="No collections yet"
        emptyHint="A collection is a hand-picked list of games, such as “Best racing games”. Make the first one."
        emptyAction={<NewCollectionLink size="lg" />}
      />
    </div>
  );
}
