'use client';

import { ListPagesQuerySchema, type AdminPageSummary } from '@zappyo/validation';
import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { CONTENT_BIN_TOASTS, restoreConfirm } from '@/lib/content-bin';
import { routes } from '@/lib/routes';

import { usePages, useRestorePage } from '../api/pages.queries';
import { pageBinColumns } from './pages.columns';

const COLUMNS = pageBinColumns();

/**
 * `/pages/trash` (P8-AD-11; kyp/adminpanel/screens.md): the pages in the bin, searched, sorted and paged by
 * the API. **Restore** asks first, as the page comes back as a draft; a slug another page took meanwhile
 * stays in the dialog with the API's words. The page needs `pages.manage`, which also deletes pages.
 */
export function PagesBinScreen(): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  const state = useUrlTableState(ListPagesQuerySchema);
  const query = usePages({ ...state.params, deleted: 'only' });
  const restore = useRestorePage();

  function rowActions(page: AdminPageSummary): RowAction[] {
    return [
      {
        label: 'Restore',
        confirm: restoreConfirm('page', page.title),
        onSelect: async () => {
          await restore.mutateAsync(page.id);
          toast.success(CONTENT_BIN_TOASTS.restored(page.title));
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bin"
        headingRef={heading}
        description="Pages moved to the bin. Restore one to bring it back as a draft."
        actions={
          <Button asChild variant="soft">
            <Link href={routes.pages()}>
              <ArrowLeft aria-hidden="true" />
              Back to the pages
            </Link>
          </Button>
        }
      />
      <DataTable
        label="Pages in the bin"
        subject="the pages in the bin"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(page) => page.id}
        getRowLabel={(page) => page.title}
        searchLabel="Search by title or slug"
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Trash2 />}
        emptyTitle="The bin is empty"
        emptyHint="Pages moved to the bin wait here until they are restored."
      />
    </div>
  );
}
