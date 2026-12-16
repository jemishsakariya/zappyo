'use client';

import type { AdminAdCampaign, AdminAdPlacement } from '@zappyo/validation';
import { TriangleAlert } from 'lucide-react';
import { useState, type JSX, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  DateTimeField,
  FormSection,
  MediaFormField,
  MultiSelectField,
  NumberField,
  RadioField,
  SwitchField,
  TextField,
  useAppForm,
} from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useCreateAdCampaign, useUpdateAdCampaign } from '../api/ads.queries';
import { CAMPAIGN_KIND_LABELS } from '../lib/ad-labels';
import {
  campaignBodyOf,
  CampaignFormSchema,
  campaignOverlaps,
  campaignValuesOf,
  emptyCampaign,
  overlapMessage,
  updateCampaignBodyOf,
  type CampaignOutput,
  type CampaignValues,
} from '../lib/campaign-form';

const FIELD_LABELS = {
  kind: 'Kind',
  name: 'Name',
  image: 'Image',
  targetUrl: 'Where it leads',
  altText: 'Image description',
  startsAt: 'Starts',
  endsAt: 'Ends',
  priority: 'Priority',
  isEnabled: 'On',
  placementIds: 'Placements',
};

const KIND_OPTIONS = [
  {
    value: 'PROMO',
    label: CAMPAIGN_KIND_LABELS.PROMO,
    hint: 'A game, a collection or a page of our own.',
  },
  {
    value: 'SPONSOR',
    label: CAMPAIGN_KIND_LABELS.SPONSOR,
    hint: 'A paid banner of a sponsor, labelled as an advertisement on the website.',
  },
];

/**
 * The warnings under the placements: another campaign that runs in the same placement at the same time
 * (with the rule that decides which one shows), and a chosen placement our promotions do not fill.
 */
function CampaignWarnings({
  campaigns,
  placements,
  selfId,
}: {
  campaigns: readonly AdminAdCampaign[];
  placements: readonly AdminAdPlacement[];
  selfId: string | null;
}): JSX.Element | null {
  const { control } = useFormContext<CampaignValues>();
  const [startsAt, endsAt, isEnabled, placementIds, priority] = useWatch({
    control,
    name: ['startsAt', 'endsAt', 'isEnabled', 'placementIds', 'priority'],
  });
  const overlaps = campaignOverlaps(
    { startsAt, endsAt, isEnabled, placementIds },
    campaigns,
    placements,
    selfId,
    new Date(),
  );
  const notFilled = placements.filter(
    (placement) => placementIds.includes(placement.id) && placement.filledBy !== 'internal_promo',
  );
  const messages = [
    ...overlaps.map((overlap) => overlapMessage(overlap, Number.isFinite(priority) ? priority : 0)),
    ...notFilled.map(
      (placement) =>
        `${placement.name} is not filled by our own promotions, so the campaign does not show there until it is (Placements).`,
    ),
  ];
  if (messages.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Warnings" className="flex flex-col gap-2">
      {messages.map((message) => (
        <li
          key={message}
          className="flex items-start gap-2 rounded-md border border-warning bg-surf2 px-3 py-2 text-body-sm"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>{message}</span>
        </li>
      ))}
    </ul>
  );
}

type CampaignDialogProps = {
  campaign: AdminAdCampaign | null;
  campaigns: readonly AdminAdCampaign[];
  placements: readonly AdminAdPlacement[];
  onClose: () => void;
  onStale: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Adds a campaign or changes one (P5-AD-05). */
export function CampaignDialog({
  campaign,
  campaigns,
  placements,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: CampaignDialogProps): JSX.Element {
  const isNew = campaign === null;
  const form = useAppForm(
    CampaignFormSchema,
    campaign === null ? emptyCampaign(new Date()) : campaignValuesOf(campaign),
  );
  const [opened] = useState(campaign);
  const create = useCreateAdCampaign();
  const update = useUpdateAdCampaign();

  async function save(values: CampaignOutput): Promise<undefined> {
    if (opened === null) {
      await create.mutateAsync(campaignBodyOf(values));
    } else {
      await update.mutateAsync({
        campaignId: opened.id,
        body: updateCampaignBodyOf(values, opened),
      });
    }
    onClose();
    return undefined;
  }

  function closeUnlessKept(): void {
    if (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeUnlessKept();
        }
      }}
    >
      <DialogContent
        title={isNew ? 'New campaign' : `Campaign: ${campaign.name}`}
        description="A banner of our own or of a direct sponsor: an image, a link and the dates it runs."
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
        <AppForm
          form={form}
          label={isNew ? 'New campaign' : 'Campaign'}
          onSave={save}
          saveLabel={isNew ? 'Add campaign' : 'Save'}
          savedMessage={`${isNew ? 'Campaign added' : 'Campaign saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          valueText={(name, value) =>
            name === 'image' && typeof value === 'object' && value !== null
              ? 'a new image'
              : undefined
          }
          onCancel={onClose}
          onReloadLatest={onStale}
        >
          <RadioField<CampaignValues> name="kind" label="Kind" options={KIND_OPTIONS} />
          <TextField<CampaignValues> name="name" label="Name" required autoComplete="off" />
          <MediaFormField<CampaignValues>
            name="image"
            label="Image"
            kind="IMAGE"
            minSize={{ width: 728, height: 90 }}
            hint="From the media library. As wide as the placement, such as 728 × 90 pixels for a leaderboard."
          />
          <TextField<CampaignValues>
            name="altText"
            label="Image description"
            required
            autoComplete="off"
            hint="What the image says, for people who cannot see it."
          />
          <TextField<CampaignValues>
            name="targetUrl"
            label="Where it leads"
            required
            autoComplete="off"
            placeholder="/collection/summer-games or https://sponsor.example"
            hint="An https:// address, or a path on this site that starts with /."
          />
          <FormSection title="When and where" description="The dates are in your own time zone.">
            <div className="grid gap-4 sm:grid-cols-2">
              <DateTimeField<CampaignValues> name="startsAt" label="Starts" required />
              <DateTimeField<CampaignValues>
                name="endsAt"
                label="Ends"
                hint="Leave empty to run until it is turned off."
              />
            </div>
            <MultiSelectField<CampaignValues>
              name="placementIds"
              label="Placements"
              required
              options={placements.map((placement) => ({
                value: placement.id,
                label: placement.name,
              }))}
            />
            <NumberField<CampaignValues>
              name="priority"
              label="Priority"
              required
              min={0}
              max={100}
              step={1}
              hint="From 0 to 100. When two campaigns run in one placement, the higher priority shows."
            />
            <CampaignWarnings
              campaigns={campaigns}
              placements={placements}
              selfId={campaign?.id ?? null}
            />
          </FormSection>
          <SwitchField<CampaignValues> name="isEnabled" label="On" />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
