'use client';

import { PaginationQuerySchema, type AdminAdUnit } from '@zappyo/validation';
import { Plus, RectangleHorizontal } from 'lucide-react';
import { useMemo, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type DataTableColumn, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useAdPlacements, useAdUnitsPage, useDeleteAdUnit } from '../api/ads.queries';
import { FORMAT_SHORT_LABELS, providerName } from '../lib/ad-labels';

import { UnitDialog } from './unit-dialog';

type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit'; unitId: string; opener: HTMLElement | null };

function unitColumns(
  onEdit: ((unit: AdminAdUnit, opener: HTMLElement) => void) | null,
): DataTableColumn<AdminAdUnit>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      cell: (unit) =>
        onEdit === null ? (
          <span className="font-semibold">{unit.name}</span>
        ) : (
          <button
            type="button"
            className="text-start font-semibold text-ink hover:underline"
            onClick={(event) => {
              onEdit(unit, event.currentTarget);
            }}
          >
            {unit.name}
          </button>
        ),
    },
    {
      id: 'isEnabled',
      header: 'On',
      card: 'status',
      widthClass: 'w-24',
      cell: (unit) => <StatusBadge kind="switch" status={unit.isEnabled ? 'ON' : 'OFF'} />,
    },
    { id: 'provider', header: 'Provider', cell: (unit) => providerName(unit.provider) },
    { id: 'format', header: 'Kind', cell: (unit) => FORMAT_SHORT_LABELS[unit.format] },
    {
      id: 'providerUnitId',
      header: 'Unit id',
      cell: (unit) =>
        unit.providerUnitId === '' ? (
          <span className="text-mute">None</span>
        ) : (
          <code className="font-mono">{unit.providerUnitId}</code>
        ),
    },
    {
      id: 'placement',
      header: 'Placement',
      cell: (unit) => {
        if (unit.placement !== null) {
          return unit.placement.name;
        }
        return unit.format === 'DISPLAY' ? 'None yet' : 'In games';
      },
    },
  ];
}

/**
 * `/ads/units` (P5-AD-04): the providers' ad unit ids. A display unit fills one placement; an in-game unit
 * serves the games' breaks.
 */
export function AdUnitsScreen(): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useAdUnitsPage(state.params);
  const placements = useAdPlacements();
  const mayManage = useCan('ads.manage');
  const remove = useDeleteAdUnit();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen =
    open?.kind === 'edit' ? query.data?.data.find((unit) => unit.id === open.unitId) : undefined;

  const columns = useMemo(
    () =>
      unitColumns(
        mayManage
          ? (unit, opener) => {
              setOpen({ kind: 'edit', unitId: unit.id, opener });
            }
          : null,
      ),
    [mayManage],
  );

  function rowActions(unit: AdminAdUnit): RowAction[] {
    return [
      {
        label: 'Edit…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', unitId: unit.id, opener });
        },
      },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete the ad unit ${unit.name}?`,
          description:
            unit.placement === null
              ? 'Zappyo stops asking for ads with this id. This cannot be undone.'
              : `${unit.placement.name} is left without an ad unit. This cannot be undone.`,
          confirmLabel: 'Delete ad unit',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(unit.id);
          toast.success(`Ad unit ${unit.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      },
    ];
  }

  const placementList = placements.data ?? [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ad units"
        headingRef={heading}
        description="Each provider’s id for one kind of ad. A display unit fills one placement; an in-game unit serves the games’ breaks."
        actions={
          mayManage ? (
            <Button
              variant="accent"
              onClick={(event) => {
                setOpen({ kind: 'new', opener: event.currentTarget });
              }}
            >
              <Plus aria-hidden="true" />
              New ad unit
            </Button>
          ) : undefined
        }
      />
      <DataTable
        label="Ad units"
        subject="the ad units"
        columns={columns}
        query={query}
        state={state}
        getRowId={(unit) => unit.id}
        getRowLabel={(unit) => unit.name}
        {...(mayManage ? { rowActions } : {})}
        fallbackFocusTo={heading}
        emptyIcon={<RectangleHorizontal />}
        emptyTitle="No ad units yet"
        emptyHint="Add the ad unit ids AdSense gives you once the site is approved. Our own promotions need none."
      />
      {open?.kind === 'new' ? (
        <UnitDialog
          unit={null}
          placements={placementList}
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
        <UnitDialog
          key={reloads}
          unit={chosen}
          placements={placementList}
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
