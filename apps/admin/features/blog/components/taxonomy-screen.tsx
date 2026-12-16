'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type JSX,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

import { Button, Dialog, DialogContent } from '@zappyo/ui';

import { DataTable, type DataTableColumn, type RowAction } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import type { UrlTableState } from '@/hooks/use-url-table-state';
import type { ListResult } from '@/services/api-client';

/*
 * The frame of the blog categories, tags and authors screens (P4-AD-13): a table whose name button and
 * Edit… open a dialog editor, New in the header and the empty state, and Delete… in the row menu.
 */

/** What the screen gives the dialog of one kind. */
export type TaxonomyDialogProps<Row> = {
  /** The row to change, or `null` for a new one. */
  item: Row | null;
  onClose: () => void;
  /** After someone else changed the row: the table loads again, and the dialog opens on the latest. */
  onStale: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * The dialog around a form: closing with unsaved changes asks first, and focus goes back to the button
 * that opened it (or the heading, when that row is gone).
 */
export function TaxonomyDialog({
  title,
  description,
  isDirty,
  onClose,
  returnFocusTo,
  fallbackFocusTo,
  children,
}: {
  title: string;
  description: string;
  isDirty: boolean;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
  children: ReactNode;
}): JSX.Element {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && (!isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE))) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={title}
        description={description}
        className="max-w-180"
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo.current;
          if (target !== null) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** The name of a row as the button that opens its edit dialog, with its address under it. */
export function NameButton({
  name,
  address,
  onOpen,
}: {
  name: string;
  address: string | null;
  onOpen: (opener: HTMLElement) => void;
}): JSX.Element {
  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        className="text-start font-semibold text-ink hover:underline"
        onClick={(event) => {
          onOpen(event.currentTarget);
        }}
      >
        {name}
      </button>
      {address === null ? null : <span className="text-meta text-mute">{address}</span>}
    </div>
  );
}

type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit'; id: string; opener: HTMLElement | null };

export type TaxonomyScreenProps<Row extends { id: string; name: string }> = {
  title: string;
  description: string;
  /** The table's name ("Blog categories") and what it holds ("the blog categories"). */
  label: string;
  subject: string;
  /** "New category". */
  newLabel: string;
  emptyIcon: ReactElement;
  emptyTitle: string;
  emptyHint: string;
  query: UseQueryResult<ListResult<Row>>;
  state: UrlTableState<unknown>;
  /** The columns; the name column opens the edit dialog with `onEdit`. */
  columns: (onEdit: (row: Row, opener: HTMLElement) => void) => DataTableColumn<Row>[];
  /** The row menu's Delete…, asked first. */
  deleteAction: (row: Row) => RowAction;
  dialog: ComponentType<TaxonomyDialogProps<Row>>;
};

export function TaxonomyScreen<Row extends { id: string; name: string }>({
  title,
  description,
  label,
  subject,
  newLabel,
  emptyIcon,
  emptyTitle,
  emptyHint,
  query,
  state,
  columns,
  deleteAction,
  dialog: EditDialog,
}: TaxonomyScreenProps<Row>): JSX.Element {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest row.
  const [reloads, setReloads] = useState(0);
  // Focus goes to the heading after a delete, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  // Read from the page as it is now, so the dialog shows what another admin changed meanwhile.
  const chosen =
    open?.kind === 'edit' ? query.data?.data.find((row) => row.id === open.id) : undefined;
  // Made once: new columns on every render would draw new cells, and the name button would lose focus.
  const tableColumns = useMemo(
    () =>
      columns((row, opener) => {
        setOpen({ kind: 'edit', id: row.id, opener });
      }),
    [columns],
  );

  function close(): void {
    setOpen(null);
  }

  function newButton(): JSX.Element {
    return (
      <Button
        variant="accent"
        onClick={(event) => {
          setOpen({ kind: 'new', opener: event.currentTarget });
        }}
      >
        <Plus aria-hidden="true" />
        {newLabel}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        headingRef={heading}
        description={description}
        actions={newButton()}
      />
      <DataTable
        label={label}
        subject={subject}
        columns={tableColumns}
        query={query}
        state={state}
        getRowId={(row) => row.id}
        getRowLabel={(row) => row.name}
        searchLabel="Search by name or slug"
        rowActions={(row) => [
          {
            label: 'Edit…',
            onSelect: (opener) => {
              setOpen({ kind: 'edit', id: row.id, opener });
            },
          },
          deleteAction(row),
        ]}
        fallbackFocusTo={heading}
        emptyIcon={emptyIcon}
        emptyTitle={emptyTitle}
        emptyHint={emptyHint}
        emptyAction={newButton()}
      />
      {open?.kind === 'new' ? (
        <EditDialog
          item={null}
          onClose={close}
          onStale={async () => {
            await query.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <EditDialog
          key={reloads}
          item={chosen}
          onClose={close}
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
