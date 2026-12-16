import {
  AdCampaignKindSchema,
  AdCampaignTargetSchema,
  campaignStatusAt,
  IdSchema,
  MediaAssetSummarySchema,
  type AdCampaignStatus,
  type AdminAdCampaign,
  type AdminAdPlacement,
  type CreateAdCampaignBody,
  type UpdateAdCampaignBody,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The campaign dialog (P5-AD-05, `/ads/campaigns`): our own promotions and direct sponsorships, served by
 * `internal_promo` (decision 0027 point 1). The image is chosen from the media library by id (decision
 * 0026), the target is an `https://` address or a path on this site (point 10), and the status follows
 * the dates and the switch (`campaignStatusAt`).
 */

const CampaignBaseSchema = z.object({
  kind: AdCampaignKindSchema,
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  image: MediaAssetSummarySchema.nullable().refine((image) => image !== null, {
    message: 'Choose the image the campaign shows.',
  }),
  targetUrl: z
    .string()
    .trim()
    .refine((target) => AdCampaignTargetSchema.safeParse(target).success, {
      message: 'Use an https:// address or a path on this site that starts with /.',
    }),
  altText: z
    .string()
    .trim()
    .min(1, 'Describe the image for people who cannot see it.')
    .max(200, 'Use at most 200 characters.'),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  priority: z
    .number({ message: 'Enter a priority from 0 to 100.' })
    .int('Enter a whole number.')
    .min(0, 'Use 0 or more.')
    .max(100, 'Use at most 100.'),
  isEnabled: z.boolean(),
  placementIds: z.array(IdSchema).min(1, 'Choose at least one placement.'),
});

export type CampaignValues = z.input<typeof CampaignBaseSchema>;
export type CampaignOutput = z.output<typeof CampaignBaseSchema>;

/** The dialog's schema: the shared rules, plus a start date and an end after the start. */
export const CampaignFormSchema: z.ZodType<CampaignOutput, CampaignValues> =
  CampaignBaseSchema.superRefine((values, context) => {
    if (values.startsAt === null) {
      context.addIssue({ code: 'custom', path: ['startsAt'], message: 'Choose when it starts.' });
      return;
    }
    if (values.endsAt !== null && Date.parse(values.endsAt) <= Date.parse(values.startsAt)) {
      context.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The end must be after the start.',
      });
    }
  });

export function emptyCampaign(now: Date): CampaignValues {
  const start = new Date(now);
  start.setSeconds(0, 0);
  return {
    kind: 'PROMO',
    name: '',
    image: null,
    targetUrl: '',
    altText: '',
    startsAt: start.toISOString(),
    endsAt: null,
    priority: 0,
    isEnabled: true,
    placementIds: [],
  };
}

export function campaignValuesOf(campaign: AdminAdCampaign): CampaignValues {
  return {
    kind: campaign.kind,
    name: campaign.name,
    image: campaign.image,
    targetUrl: campaign.targetUrl,
    altText: campaign.altText,
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
    priority: campaign.priority,
    isEnabled: campaign.isEnabled,
    placementIds: campaign.placements.map((placement) => placement.id),
  };
}

/** The save body: every field, the image by its id. */
export function campaignBodyOf(values: CampaignOutput): CreateAdCampaignBody {
  return {
    kind: values.kind,
    name: values.name,
    imageMediaId: values.image?.id ?? '',
    targetUrl: values.targetUrl,
    altText: values.altText,
    startsAt: values.startsAt ?? '',
    endsAt: values.endsAt,
    priority: values.priority,
    isEnabled: values.isEnabled,
    placementIds: values.placementIds,
  };
}

export function updateCampaignBodyOf(
  values: CampaignOutput,
  campaign: AdminAdCampaign,
): UpdateAdCampaignBody {
  return { ...campaignBodyOf(values), updatedAt: campaign.updatedAt };
}

/** A campaign's status now, from its dates and switch. */
export function statusNow(campaign: AdminAdCampaign, now: Date): AdCampaignStatus {
  return campaignStatusAt(
    {
      isEnabled: campaign.isEnabled,
      startsAt: new Date(campaign.startsAt),
      endsAt: campaign.endsAt === null ? null : new Date(campaign.endsAt),
    },
    now,
  );
}

/** Another campaign that runs in one of the same placements at the same time. */
export type CampaignOverlap = {
  placementName: string;
  otherName: string;
  otherPriority: number;
};

function rangesMeet(
  startA: number,
  endA: number | null,
  startB: number,
  endB: number | null,
): boolean {
  return (endB === null || startA < endB) && (endA === null || startB < endA);
}

/**
 * The other campaigns that would show in one of the same placements at the same time: on, not ended, and
 * with dates that meet. The campaign being edited is left out.
 */
export function campaignOverlaps(
  draft: {
    startsAt: string | null;
    endsAt: string | null;
    isEnabled: boolean;
    placementIds: readonly string[];
  },
  campaigns: readonly AdminAdCampaign[],
  placements: readonly AdminAdPlacement[],
  selfId: string | null,
  now: Date,
): CampaignOverlap[] {
  if (!draft.isEnabled || draft.startsAt === null) {
    return [];
  }
  const start = Date.parse(draft.startsAt);
  const end = draft.endsAt === null ? null : Date.parse(draft.endsAt);
  if (Number.isNaN(start) || (end !== null && end <= start)) {
    return [];
  }
  const overlaps: CampaignOverlap[] = [];
  for (const other of campaigns) {
    if (
      other.id === selfId ||
      statusNow(other, now) === 'OFF' ||
      statusNow(other, now) === 'ENDED'
    ) {
      continue;
    }
    const otherEnd = other.endsAt === null ? null : Date.parse(other.endsAt);
    if (!rangesMeet(start, end, Date.parse(other.startsAt), otherEnd)) {
      continue;
    }
    for (const shared of other.placements) {
      if (draft.placementIds.includes(shared.id)) {
        overlaps.push({
          placementName:
            placements.find((placement) => placement.id === shared.id)?.name ?? shared.name,
          otherName: other.name,
          otherPriority: other.priority,
        });
      }
    }
  }
  return overlaps;
}

/** The warning of one overlap, with the rule that decides which campaign shows. */
export function overlapMessage(overlap: CampaignOverlap, priority: number): string {
  const start = `“${overlap.otherName}” also runs on ${overlap.placementName} at the same time.`;
  if (overlap.otherPriority === priority) {
    return `${start} Both have priority ${priority}: the one with the higher priority shows, so give one a higher priority to decide.`;
  }
  const winner = priority > overlap.otherPriority ? 'This campaign' : `“${overlap.otherName}”`;
  return `${start} The one with the higher priority shows: ${winner} (priority ${Math.max(
    priority,
    overlap.otherPriority,
  )}).`;
}
