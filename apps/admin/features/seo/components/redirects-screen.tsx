'use client';

import { ListRedirectsQuerySchema, type AdminRedirect } from '@zappyo/validation';
import { Link2, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableFilter, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useDeleteRedirect, useRedirects } from '../api/redirects.queries';

import { RedirectDialog } from './redirect-dialog';
import { redirectColumns } from './redirects.columns';

const SOURCE_FILTER: DataTableFilter = {
  key: 'source',
  label: 'Made',
  options: [
    { value: 'automatic', label: 'Automatic' },
    { value: 'manual', label: 'Manual' },
  ],
};

/** The open dialog: a new redirect, or the edit dialog of one, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit'; redirectId: string; opener: HTMLElement | null };

/** The button that opens the empty dialog, in the page header and in the empty state. */
function NewRedirectButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }): JSX.Element {
  return (
    <Button
      variant="accent"
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      <Plus aria-hidden="true" />
      New redirect
    </Button>
  );
}

/** Says where a redirect went instead of the target typed, until dismissed. */
function ChainNotice({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}): JSX.Element {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-md border border-warning bg-surf2 px-4 py-3 text-body-sm"
    >
      <p className="flex-1">{message}</p>
      <Button variant="soft" size="sm" onClick={onDismiss} aria-label="Dismiss">
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * `/seo/redirects` (P4-AD-04; kyp/adminpanel/screens.md): old paths of this site sent to new ones, those
 * made when a page's address changed and those added by hand, searched, filtered and paged on the server.
 */
export function RedirectsScreen(): JSX.Element {
  const state = useUrlTableState(ListRedirectsQuerySchema);
  const query = useRedirects(state.params);
  const remove = useDeleteRedirect();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [chainNotice, setChainNotice] = useState<string | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest redirect.
  const [reloads, setReloads] = useState(0);
  // Focus goes to the heading after a delete, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  // Read from the page as it is now, so the dialog shows what another admin changed meanwhile.
  const chosen =
    open?.kind === 'edit'
      ? query.data?.data.find((redirect) => redirect.id === open.redirectId)
      : undefined;

  // Made once: new columns on every render would draw new cells, and the path button would lose focus.
  const columns = useMemo(
    () =>
      redirectColumns((redirect, opener) => {
        setOpen({ kind: 'edit', redirectId: redirect.id, opener });
      }),
    [],
  );

  function close(): void {
    setOpen(null);
  }

  function openNew(opener: HTMLElement): void {
    setOpen({ kind: 'new', opener });
  }

  function rowActions(redirect: AdminRedirect): RowAction[] {
    return [
      {
        label: 'Edit…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', redirectId: redirect.id, opener });
        },
      },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete the redirect from ${redirect.fromPath}?`,
          description: `Visitors who ask for ${redirect.fromPath} get “Page not found” again. This cannot be undone.`,
          confirmLabel: 'Delete redirect',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(redirect.id);
          toast.success(`Redirect from ${redirect.fromPath} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Redirects"
        headingRef={heading}
        description="Old addresses of this site sent to new ones. A redirect is added automatically when a live page’s address changes."
        actions={<NewRedirectButton onOpen={openNew} />}
      />
      {chainNotice === null ? null : (
        <ChainNotice
          message={chainNotice}
          onDismiss={() => {
            setChainNotice(null);
          }}
        />
      )}
      <DataTable
        label="Redirects"
        subject="the redirects"
        columns={columns}
        query={query}
        state={state}
        getRowId={(redirect) => redirect.id}
        getRowLabel={(redirect) => redirect.fromPath}
        searchLabel="Search by path"
        filters={[SOURCE_FILTER]}
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Link2 />}
        emptyTitle="No redirects yet"
        emptyHint="When a live page’s address changes, its old address redirects here automatically. You can also add one by hand."
        emptyAction={<NewRedirectButton onOpen={openNew} />}
      />
      {open?.kind === 'new' ? (
        <RedirectDialog
          redirect={null}
          onClose={close}
          onChained={setChainNotice}
          onStale={async () => {
            await query.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <RedirectDialog
          key={reloads}
          redirect={chosen}
          onClose={close}
          onChained={setChainNotice}
          onStale={async () => {
            await query.refetch();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
    </div>
  );
}
