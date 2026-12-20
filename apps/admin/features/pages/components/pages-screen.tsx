'use client';

import { CONTENT_STATUSES, ListPagesQuerySchema, type AdminPageSummary } from '@zappyo/validation';
import { FileText, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableFilter, type RowAction } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { moveToBinConfirm } from '@/lib/content-bin';
import { routes } from '@/lib/routes';

import { usePages } from '../api/pages.queries';
import { useMovePageToBin } from '../hooks/use-move-page-to-bin';

import { pageColumns } from './pages.columns';

const COLUMNS = pageColumns();

const STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  options: CONTENT_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.content[status].label,
  })),
};

/** The link to the empty editor, in the page header and in the empty state. */
function NewPageLink({ size }: { size?: 'lg' }): JSX.Element {
  return (
    <Button asChild variant="accent" size={size}>
      <Link href={routes.newPage()}>
        <Plus aria-hidden="true" />
        New page
      </Link>
    </Button>
  );
}

/**
 * `/pages` (P4-AD-08; kyp/adminpanel/screens.md): the CMS pages (About, the policies…) with their status,
 * the menus that may list them and their last change, searched, filtered and paged on the server. **Move to
 * bin** asks first and offers Undo in its toast; the header links to the **Bin** (P8-AD-11).
 */
export function PagesScreen(): JSX.Element {
  const state = useUrlTableState(ListPagesQuerySchema);
  const query = usePages(state.params);
  const moveToBin = useMovePageToBin();
  // Focus goes to the heading after a move to the bin, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);

  function rowActions(page: AdminPageSummary): RowAction[] {
    return [
      { label: 'Edit', href: routes.page(page.id) },
      {
        label: 'Move to bin',
        destructive: true,
        confirm: moveToBinConfirm('page', page.title),
        onSelect: () => moveToBin(page),
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pages"
        headingRef={heading}
        description="Pages of the website with your own text, such as About us and the policies. Each lives at its own address and can be listed in the header or footer."
        actions={
          <>
            <Button asChild variant="soft">
              <Link href={routes.pagesBin()}>
                <Trash2 aria-hidden="true" />
                Bin
              </Link>
            </Button>
            <NewPageLink />
          </>
        }
      />
      <DataTable
        label="Pages"
        subject="the pages"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(page) => page.id}
        getRowLabel={(page) => page.title}
        searchLabel="Search by title or slug"
        filters={[STATUS_FILTER]}
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<FileText />}
        emptyTitle="No pages yet"
        emptyHint="A page holds your own text at its own address, such as /about or /privacy-policy. Make the first one."
        emptyAction={<NewPageLink size="lg" />}
      />
    </div>
  );
}
