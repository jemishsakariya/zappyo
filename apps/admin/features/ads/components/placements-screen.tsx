'use client';

import { PaginationQuerySchema, type AdminAdPlacement } from '@zappyo/validation';
import { LayoutTemplate, Plus } from 'lucide-react';
import { useMemo, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableColumn, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useAdPlacementsPage,
  useAdProviders,
  useDeleteAdPlacement,
  useUpdateAdPlacement,
} from '../api/ads.queries';
import { devicesText, pageTypesText, sizesText } from '../lib/ad-labels';
import { fillerText } from '../lib/placement-form';

import { PlacementDialog } from './placement-dialog';

/** The open dialog and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit'; placementId: string; opener: HTMLElement | null };

/** The placements table's columns; the name opens the dialog for an admin who may change it. */
function placementColumns(
  onEdit: ((placement: AdminAdPlacement, opener: HTMLElement) => void) | null,
): DataTableColumn<AdminAdPlacement>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      cell: (placement) => (
        <span className="flex flex-col gap-0.5">
          {onEdit === null ? (
            <span className="font-semibold">{placement.name}</span>
          ) : (
            <button
              type="button"
              className="text-start font-semibold text-ink hover:underline"
              onClick={(event) => {
                onEdit(placement, event.currentTarget);
              }}
            >
              {placement.name}
            </button>
          )}
          <code className="font-mono text-meta text-mute">{placement.key}</code>
        </span>
      ),
    },
    {
      id: 'isEnabled',
      header: 'Shown',
      card: 'status',
      widthClass: 'w-24',
      cell: (placement) => (
        <StatusBadge kind="switch" status={placement.isEnabled ? 'ON' : 'OFF'} />
      ),
    },
    {
      id: 'pageTypes',
      header: 'Pages',
      cell: (placement) => pageTypesText(placement.pageTypes),
    },
    {
      id: 'devices',
      header: 'Devices',
      hideBelow: 'lg',
      cell: (placement) => devicesText(placement.devices),
    },
    {
      id: 'sizes',
      header: 'Reserved size',
      hideBelow: 'xl',
      cell: (placement) => <span className="tabular-nums">{sizesText(placement.sizes)}</span>,
    },
    {
      id: 'filledBy',
      header: 'Filled by',
      cell: (placement) => fillerText(placement),
    },
  ];
}

/** "New placement", in the page header. */
function NewPlacementButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }): JSX.Element {
  return (
    <Button
      variant="accent"
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      <Plus aria-hidden="true" />
      New placement
    </Button>
  );
}

/**
 * `/ads/placements` (P5-AD-03): the places ads may show on the website. The six of the website are always
 * there (they can be turned off, never deleted); `ads.manage` may add homepage placements. Everyone with
 * `ads.view` reads the table.
 */
export function AdPlacementsScreen(): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useAdPlacementsPage(state.params);
  const providers = useAdProviders();
  const mayManage = useCan('ads.manage');
  const update = useUpdateAdPlacement();
  const remove = useDeleteAdPlacement();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen =
    open?.kind === 'edit'
      ? query.data?.data.find((placement) => placement.id === open.placementId)
      : undefined;

  const columns = useMemo(
    () =>
      placementColumns(
        mayManage
          ? (placement, opener) => {
              setOpen({ kind: 'edit', placementId: placement.id, opener });
            }
          : null,
      ),
    [mayManage],
  );

  function rowActions(placement: AdminAdPlacement): RowAction[] {
    const actions: RowAction[] = [
      {
        label: 'Edit…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', placementId: placement.id, opener });
        },
      },
      {
        label: placement.isEnabled ? 'Turn off' : 'Turn on',
        onSelect: async () => {
          await update.mutateAsync({
            placementId: placement.id,
            body: { isEnabled: !placement.isEnabled, updatedAt: placement.updatedAt },
          });
          toast.success(
            `${placement.name} turned ${placement.isEnabled ? 'off' : 'on'}. ${WEBSITE_UPDATE_NOTE}`,
          );
        },
      },
    ];
    if (!placement.isSystem) {
      actions.push({
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete the placement ${placement.name}?`,
          description: `An ad section of the homepage that names ${placement.key} shows nothing from then on. This cannot be undone.`,
          confirmLabel: 'Delete placement',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(placement.id);
          toast.success(`Placement ${placement.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      });
    }
    return actions;
  }

  function openNew(opener: HTMLElement): void {
    setOpen({ kind: 'new', opener });
  }

  const dialogProviders = providers.data ?? [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Placements"
        headingRef={heading}
        description="The places on the website where an ad may show. The website’s own six are always listed: turn one off to leave it out of the page."
        actions={mayManage ? <NewPlacementButton onOpen={openNew} /> : undefined}
      />
      <DataTable
        label="Placements"
        subject="the placements"
        columns={columns}
        query={query}
        state={state}
        getRowId={(placement) => placement.id}
        getRowLabel={(placement) => placement.name}
        {...(mayManage ? { rowActions } : {})}
        fallbackFocusTo={heading}
        emptyIcon={<LayoutTemplate />}
        emptyTitle="No placements yet"
        emptyHint="Run the database seed to add the website’s six placements."
      />
      {open?.kind === 'new' ? (
        <PlacementDialog
          placement={null}
          providers={dialogProviders}
          onClose={() => {
            setOpen(null);
          }}
          onStale={async () => {
            await query.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <PlacementDialog
          key={reloads}
          placement={chosen}
          providers={dialogProviders}
          onClose={() => {
            setOpen(null);
          }}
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
