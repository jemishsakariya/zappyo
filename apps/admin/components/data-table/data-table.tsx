'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import {
  createColumnHelper,
  functionalUpdate,
  rowSelectionFeature,
  tableFeatures,
  useTable,
  type RowData,
  type RowSelectionState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, SearchX } from 'lucide-react';
import { useMemo, useRef, useState, type JSX, type ReactNode, type RefObject } from 'react';

import { Button, Checkbox, EmptyState, cn } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, TableSkeleton } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import type { UrlTableState } from '@/hooks/use-url-table-state';
import type { ListResult } from '@/services/api-client';

import { BulkBar } from './bulk-bar';
import { DataTablePagination, type PageStep } from './data-table-pagination';
import { DataTableToolbar } from './data-table-toolbar';
import { RowActionsMenu } from './row-actions-menu';
import type { BulkAction, ConfirmSpec, DataTableColumn, DataTableFilter, RowAction } from './types';
import { useNarrowScreen } from './use-narrow-screen';

const features = tableFeatures({ rowSelectionFeature });

const SORT_ICONS = { ascending: ArrowUp, descending: ArrowDown, none: ArrowUpDown } as const;

const HIDE_BELOW: Record<NonNullable<DataTableColumn<unknown>['hideBelow']>, string> = {
  lg: 'hidden lg:table-cell',
  xl: 'hidden xl:table-cell',
  'table-864': 'hidden @min-[864px]/table:table-cell',
  'table-992': 'hidden @min-[992px]/table:table-cell',
  'table-1136': 'hidden @min-[1136px]/table:table-cell',
  'table-1232': 'hidden @min-[1232px]/table:table-cell',
  'table-1344': 'hidden @min-[1344px]/table:table-cell',
  'table-1504': 'hidden @min-[1504px]/table:table-cell',
};

type DataTableProps<Row extends RowData> = {
  /** Names the table for screen readers: "Admin users". */
  label: string;
  /** Used in the loading and error texts: "the admin users". */
  subject: string;
  columns: readonly DataTableColumn<Row>[];
  /** The list query, from the feature's hook, called with `state.params`. */
  query: UseQueryResult<ListResult<Row>>;
  state: UrlTableState<unknown>;
  getRowId: (row: Row) => string;
  /** Names one row: the checkbox is "Select {label}", the menu "Actions for {label}". */
  getRowLabel: (row: Row) => string;
  /** The search box's label ("Search admin users"). Without it, no search box. */
  searchLabel?: string;
  filters?: readonly DataTableFilter[];
  rowActions?: (row: Row) => readonly RowAction[];
  bulkActions?: readonly BulkAction<Row>[];
  /** "Nothing yet": the empty state when no search or filter is set. */
  emptyTitle: string;
  emptyHint: string;
  /** For example a "New category" button, when the admin may create one. */
  emptyAction?: ReactNode;
  emptyIcon?: ReactNode;
  /**
   * Where focus goes after a confirmed action when the button it came from is gone (a deleted row): the
   * page heading.
   */
  fallbackFocusTo?: RefObject<HTMLElement | null>;
};

/** An action waiting for its confirm dialog, and the button focus returns to afterwards. */
type PendingConfirm = { spec: ConfirmSpec; run: () => Promise<void> | void };

/** The next sort value when the header of `column` is clicked. */
function nextSort<Row>(current: string | null, column: DataTableColumn<Row>): string | null {
  const field = column.sortField;
  if (field === undefined) {
    return current;
  }
  if (current === field) {
    return `-${field}`;
  }
  if (current === `-${field}`) {
    return field;
  }
  return column.firstSort === 'desc' ? `-${field}` : field;
}

function sortDirection(
  current: string | null,
  field: string | undefined,
): 'ascending' | 'descending' | 'none' {
  if (field === undefined || current === null) {
    return 'none';
  }
  if (current === field) {
    return 'ascending';
  }
  return current === `-${field}` ? 'descending' : 'none';
}

/** Runs an action; a failure becomes an error toast with the request id. */
async function runAndReport(run: () => Promise<void> | void): Promise<void> {
  try {
    await run();
  } catch (error) {
    toast.error(error);
  }
}

/**
 * The one table of the panel (kyp/adminpanel/conventions.md section 2, ui-ux.md section 4). Paging,
 * sorting, search and filters are done by the API and live in the URL (`useUrlTableState`); the table
 * draws the four states, the toolbar, sortable headers, row menus, selection with the bulk bar, the
 * pagination, and stacked cards on a phone.
 */
export function DataTable<Row extends RowData>({
  label,
  subject,
  columns,
  query,
  state,
  getRowId,
  getRowLabel,
  searchLabel,
  filters = [],
  rowActions,
  bulkActions = [],
  emptyTitle,
  emptyHint,
  emptyAction,
  emptyIcon,
  fallbackFocusTo,
}: DataTableProps<Row>): JSX.Element {
  const narrow = useNarrowScreen();
  const selectable = bulkActions.length > 0;
  // A stable empty list while loading, so the table does not rebuild its rows on every render.
  const [noRows] = useState<Row[]>([]);
  const rows = query.data?.data ?? noRows;
  const pageStepFocus = useRef<PageStep | null>(null);
  const pageKey = JSON.stringify(state.params);

  // Selection belongs to one page of one view: it is dropped when the page, sort or filters change.
  const [selection, setSelection] = useState<{ key: string; ids: RowSelectionState }>({
    key: pageKey,
    ids: {},
  });
  const rowSelection = selection.key === pageKey ? selection.ids : {};

  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const tableColumns = useMemo(() => {
    const helper = createColumnHelper<typeof features, Row>();
    return helper.columns(
      columns.map((column) =>
        helper.display({
          id: column.id,
          header: column.header,
          cell: (context) => column.cell(context.row.original),
        }),
      ),
    );
  }, [columns]);

  const table = useTable({
    features,
    columns: tableColumns,
    data: rows,
    getRowId: (row) => getRowId(row),
    enableRowSelection: selectable,
    state: { rowSelection },
    onRowSelectionChange: (updater) => {
      setSelection({ key: pageKey, ids: functionalUpdate(updater, rowSelection) });
    },
  });

  const tableRows = table.getRowModel().rows;
  const selectedRows = tableRows.filter((row) => row.getIsSelected()).map((row) => row.original);
  const columnById = new Map(columns.map((column) => [column.id, column]));

  function ask(
    spec: ConfirmSpec | undefined,
    run: () => Promise<void> | void,
    trigger: HTMLElement | null,
  ): void {
    if (spec === undefined) {
      void runAndReport(run);
      return;
    }
    returnFocus.current = trigger;
    setPending({ spec, run });
  }

  function runRowAction(action: RowAction, trigger: HTMLElement | null): void {
    const run = action.onSelect;
    if (run !== undefined) {
      ask(action.confirm, () => run(trigger), trigger);
    }
  }

  function runBulkAction(action: BulkAction<Row>, trigger: HTMLElement): void {
    const chosen = selectedRows;
    ask(
      action.confirm?.(chosen),
      async () => {
        const done = await action.onAction(chosen);
        if (done !== false) {
          setSelection({ key: pageKey, ids: {} });
        }
      },
      trigger,
    );
  }

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <LoadingRegion label={`Loading ${subject}`}>
        <TableSkeleton rows={8} columns={Math.min(columns.length, 5)} />
      </LoadingRegion>
    );
  } else if (query.isError && query.data === undefined) {
    body = (
      <LoadErrorState subject={subject} error={query.error} onRetry={() => void query.refetch()} />
    );
  } else if (rows.length === 0) {
    body = state.isFiltered ? (
      <EmptyState
        icon={<SearchX />}
        title={`No ${label.toLowerCase()} match these filters`}
        description="Try other words or filters, or clear them to see everything."
        action={
          <Button variant="soft" size="lg" onClick={state.clearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyHint}
        action={emptyAction}
      />
    );
  } else if (narrow) {
    body = (
      <ul aria-label={label} className="flex flex-col gap-3">
        {tableRows.map((row) => {
          const item = row.original;
          const pick = (place: DataTableColumn<Row>['card']): DataTableColumn<Row>[] =>
            columns.filter((column) => (column.card ?? 'field') === place);
          return (
            <li
              key={row.id}
              className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
            >
              <div className="flex items-start gap-3">
                {selectable ? (
                  <Checkbox
                    aria-label={`Select ${getRowLabel(item)}`}
                    checked={row.getIsSelected()}
                    onChange={row.getToggleSelectedHandler()}
                    className="mt-1"
                  />
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {pick('title').map((column) => (
                    <div key={column.id} className="font-bold">
                      {column.cell(item)}
                    </div>
                  ))}
                  {pick('status').map((column) => (
                    <div key={column.id}>{column.cell(item)}</div>
                  ))}
                </div>
                {rowActions === undefined ? null : (
                  <RowActionsMenu
                    rowLabel={getRowLabel(item)}
                    actions={rowActions(item)}
                    onRun={runRowAction}
                  />
                )}
              </div>
              {pick('field').length === 0 ? null : (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
                  {pick('field').map((column) => (
                    <div key={column.id} className="contents">
                      <dt className="text-mute">{column.header}</dt>
                      <dd className="min-w-0 truncate">{column.cell(item)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <div className="@container/table overflow-clip rounded-lg border border-line">
        <table
          aria-label={label}
          aria-busy={query.isFetching}
          className="w-full table-fixed border-collapse text-body-sm"
        >
          <thead className="sticky top-14 z-10 bg-surf">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="border-b border-line">
                {selectable ? (
                  <th scope="col" className="w-13 px-4 py-2.5 text-left">
                    <Checkbox
                      aria-label="Select all rows on this page"
                      checked={table.getIsAllPageRowsSelected()}
                      indeterminate={table.getIsSomePageRowsSelected()}
                      onChange={table.getToggleAllPageRowsSelectedHandler()}
                    />
                  </th>
                ) : null}
                {group.headers.map((header) => {
                  const column = columnById.get(header.column.id);
                  if (column === undefined) {
                    return null;
                  }
                  const direction = sortDirection(state.sort, column.sortField);
                  const SortIcon = SORT_ICONS[direction];
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={column.sortField === undefined ? undefined : direction}
                      className={cn(
                        'truncate px-4 py-2.5 text-left font-semibold text-mute',
                        column.align === 'end' && 'text-right',
                        column.hideBelow !== undefined && HIDE_BELOW[column.hideBelow],
                        column.widthClass,
                      )}
                    >
                      {column.sortField === undefined ? (
                        column.header
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            state.setSort(nextSort(state.sort, column));
                          }}
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1.5 rounded-sm font-semibold hover:text-ink',
                            direction !== 'none' && 'text-ink',
                          )}
                        >
                          {column.header}
                          <SortIcon aria-hidden="true" className="size-3.5" />
                        </button>
                      )}
                    </th>
                  );
                })}
                {rowActions === undefined ? null : (
                  <th scope="col" className="w-16 px-4 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            ))}
          </thead>
          <tbody>
            {tableRows.map((row) => (
              <tr
                key={row.id}
                aria-selected={selectable ? row.getIsSelected() : undefined}
                className="border-b border-line last:border-b-0 hover:bg-surf2/50 aria-selected:bg-acc/8"
              >
                {selectable ? (
                  <td className="px-4 py-2.5">
                    <Checkbox
                      aria-label={`Select ${getRowLabel(row.original)}`}
                      checked={row.getIsSelected()}
                      onChange={row.getToggleSelectedHandler()}
                    />
                  </td>
                ) : null}
                {row.getAllCells().map((cell) => {
                  const column = columnById.get(cell.column.id);
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        'truncate px-4 py-2.5',
                        column?.align === 'end' && 'text-right tabular-nums',
                        column?.hideBelow !== undefined && HIDE_BELOW[column.hideBelow],
                      )}
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  );
                })}
                {rowActions === undefined ? null : (
                  <td className="px-4 py-1.5 text-right">
                    <RowActionsMenu
                      rowLabel={getRowLabel(row.original)}
                      actions={rowActions(row.original)}
                      onRun={runRowAction}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const meta = query.data?.meta;

  return (
    <div className="flex flex-col gap-4">
      <DataTableToolbar state={state} searchLabel={searchLabel} filters={filters} />
      {selectedRows.length > 0 ? (
        <BulkBar
          rows={selectedRows}
          actions={bulkActions}
          onRun={runBulkAction}
          onClear={() => {
            setSelection({ key: pageKey, ids: {} });
          }}
        />
      ) : null}
      {body}
      {meta === undefined || rows.length === 0 ? null : (
        <DataTablePagination
          meta={meta}
          shownRows={rows.length}
          handOverRef={pageStepFocus}
          onPage={state.setPage}
          onPageSize={state.setPageSize}
        />
      )}
      {pending === null ? null : (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setPending(null);
            }
          }}
          returnFocusTo={returnFocus}
          {...(fallbackFocusTo === undefined ? {} : { fallbackFocusTo })}
          title={pending.spec.title}
          description={pending.spec.description}
          confirmLabel={pending.spec.confirmLabel}
          tone={pending.spec.tone ?? 'danger'}
          {...(pending.spec.typedConfirmation === undefined
            ? {}
            : { typedConfirmation: pending.spec.typedConfirmation })}
          confirmDisabled={pending.spec.confirmDisabled === true}
          onConfirm={pending.run}
        />
      )}
    </div>
  );
}
