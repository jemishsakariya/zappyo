'use client';

import {
  AD_CAMPAIGN_STATUSES,
  ListAdCampaignsQuerySchema,
  type AdminAdCampaign,
} from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import { Megaphone, Plus } from 'lucide-react';
import { useMemo, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import {
  DataTable,
  type DataTableColumn,
  type DataTableFilter,
  type RowAction,
} from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useActiveAdCampaigns,
  useAdCampaignsPage,
  useAdPlacements,
  useDeleteAdCampaign,
} from '../api/ads.queries';
import { CAMPAIGN_KIND_LABELS } from '../lib/ad-labels';
import { statusNow } from '../lib/campaign-form';

import { CampaignDialog } from './campaign-dialog';

type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit'; campaignId: string; opener: HTMLElement | null };

function dateText(iso: string | null): string {
  if (iso === null) {
    return 'No end';
  }
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

const STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  options: AD_CAMPAIGN_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.campaign[status].label,
  })),
};

function campaignColumns(
  onEdit: ((campaign: AdminAdCampaign, opener: HTMLElement) => void) | null,
): DataTableColumn<AdminAdCampaign>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      sortField: 'name',
      firstSort: 'asc',
      cell: (campaign) =>
        onEdit === null ? (
          <span className="font-semibold">{campaign.name}</span>
        ) : (
          <button
            type="button"
            className="text-start font-semibold text-ink hover:underline"
            onClick={(event) => {
              onEdit(campaign, event.currentTarget);
            }}
          >
            {campaign.name}
          </button>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      widthClass: 'w-32',
      // Worked out now from the dates, so a page left open does not show a stale status.
      cell: (campaign) => <StatusBadge kind="campaign" status={statusNow(campaign, new Date())} />,
    },
    { id: 'kind', header: 'Kind', cell: (campaign) => CAMPAIGN_KIND_LABELS[campaign.kind] },
    {
      id: 'placements',
      header: 'Placements',
      cell: (campaign) => campaign.placements.map((placement) => placement.name).join(', '),
    },
    {
      id: 'startsAt',
      header: 'Starts',
      hideBelow: 'lg',
      sortField: 'startsAt',
      firstSort: 'desc',
      cell: (c) => dateText(c.startsAt),
    },
    { id: 'endsAt', header: 'Ends', hideBelow: 'lg', cell: (c) => dateText(c.endsAt) },
    {
      id: 'priority',
      header: 'Priority',
      align: 'end',
      sortField: 'priority',
      firstSort: 'desc',
      hideBelow: 'xl',
      widthClass: 'w-24',
      cell: (campaign) => campaign.priority,
    },
  ];
}

/**
 * `/ads/campaigns` (P5-AD-05): our own promotions and direct sponsorships, with their status worked out
 * from their dates and switch. A campaign shows in placements filled by our own promotions.
 */
export function AdCampaignsScreen(): JSX.Element {
  const state = useUrlTableState(ListAdCampaignsQuerySchema);
  const query = useAdCampaignsPage(state.params);
  const active = useActiveAdCampaigns();
  const placements = useAdPlacements();
  const mayManage = useCan('ads.manage');
  const remove = useDeleteAdCampaign();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen =
    open?.kind === 'edit'
      ? query.data?.data.find((campaign) => campaign.id === open.campaignId)
      : undefined;

  const columns = useMemo(
    () =>
      campaignColumns(
        mayManage
          ? (campaign, opener) => {
              setOpen({ kind: 'edit', campaignId: campaign.id, opener });
            }
          : null,
      ),
    [mayManage],
  );

  function rowActions(campaign: AdminAdCampaign): RowAction[] {
    return [
      {
        label: 'Edit…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', campaignId: campaign.id, opener });
        },
      },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete the campaign ${campaign.name}?`,
          description: 'It stops showing on the website right away. This cannot be undone.',
          confirmLabel: 'Delete campaign',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(campaign.id);
          toast.success(`Campaign ${campaign.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
        },
      },
    ];
  }

  const dialogProps = {
    campaigns: active.data ?? [],
    placements: placements.data ?? [],
    onClose: () => {
      setOpen(null);
    },
    fallbackFocusTo: heading,
  };
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Campaigns"
        headingRef={heading}
        description="Our own promotions and direct sponsorships. Each runs between its dates in the placements our own promotions fill."
        actions={
          mayManage ? (
            <Button
              variant="accent"
              onClick={(event) => {
                setOpen({ kind: 'new', opener: event.currentTarget });
              }}
            >
              <Plus aria-hidden="true" />
              New campaign
            </Button>
          ) : undefined
        }
      />
      <DataTable
        label="Campaigns"
        subject="the campaigns"
        columns={columns}
        query={query}
        state={state}
        getRowId={(campaign) => campaign.id}
        getRowLabel={(campaign) => campaign.name}
        filters={[STATUS_FILTER]}
        {...(mayManage ? { rowActions } : {})}
        fallbackFocusTo={heading}
        emptyIcon={<Megaphone />}
        emptyTitle="No campaigns yet"
        emptyHint="Promote a game or a collection of our own, or show a direct sponsor’s banner."
      />
      {open?.kind === 'new' ? (
        <CampaignDialog
          {...dialogProps}
          campaign={null}
          onStale={async () => {
            await query.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <CampaignDialog
          {...dialogProps}
          key={reloads}
          campaign={chosen}
          onStale={async () => {
            await query.refetch();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
        />
      ) : null}
    </div>
  );
}
