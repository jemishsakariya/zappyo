import {
  AD_PROVIDER_FORMATS,
  AD_PROVIDER_KEYS,
  AD_PROVIDER_USES_UNITS,
  AdFormatSchema,
  AdProviderKeySchema,
  AdsenseSlotIdSchema,
  IdSchema,
  providerSupportsFormat,
  type AdFormat,
  type AdminAdPlacement,
  type AdminAdUnit,
  type AdProviderKey,
  type CreateAdUnitBody,
  type UpdateAdUnitBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { FieldOption } from '@/components/form';

import { FORMAT_LABELS, providerName } from './ad-labels';

/*
 * The ad unit dialog (P5-AD-04, `/ads/units`). A unit is a provider's own id for one ad format. A display
 * unit fills one placement (at most one unit per placement); an in-game unit (interstitial, rewarded) has
 * no placement: the game asks for it at its breaks. Only pairs that can work are offered.
 */

/** The providers that work through ad units (our own promotions work through campaigns). */
export const UNIT_PROVIDERS: readonly AdProviderKey[] = AD_PROVIDER_KEYS.filter(
  (key) => AD_PROVIDER_USES_UNITS[key],
);

/** How each provider writes its unit ids. */
export type UnitIdRule = {
  required: boolean;
  label: string;
  placeholder: string;
  hint: string;
  message: string;
};

export const UNIT_ID_RULES: Readonly<Record<AdProviderKey, UnitIdRule>> = {
  adsense_display: {
    required: true,
    label: 'Ad unit id',
    placeholder: '1234567890',
    hint: 'From AdSense, Ads, By ad unit: the 10 digits of data-ad-slot. Only the id, never the ad code.',
    message: 'Use the ad unit id as AdSense shows it: 10 digits.',
  },
  h5_games_ads: {
    required: false,
    label: 'Ad unit id',
    placeholder: '',
    hint: 'Optional: H5 Games Ads works with the publisher id alone. If Google gave you a 10-digit unit id, enter it.',
    message: 'Leave it empty, or use the 10 digits Google shows.',
  },
  internal_promo: {
    required: false,
    label: 'Ad unit id',
    placeholder: '',
    hint: 'Our own promotions need no unit.',
    message: 'Our own promotions need no unit.',
  },
};

/** Whether the unit id is right for the provider: its pattern, or empty where the id is optional. */
export function unitIdProblem(provider: AdProviderKey, unitId: string): string | null {
  const rule = UNIT_ID_RULES[provider];
  const value = unitId.trim();
  if (value === '') {
    return rule.required ? rule.message : null;
  }
  return AdsenseSlotIdSchema.safeParse(value).success ? null : rule.message;
}

const BaseUnitSchema = z.object({
  provider: AdProviderKeySchema,
  format: AdFormatSchema,
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  providerUnitId: z.string().trim().max(100, 'Use at most 100 characters.'),
  placementId: IdSchema.nullable(),
  isEnabled: z.boolean(),
});

export type UnitValues = z.input<typeof BaseUnitSchema>;
export type UnitOutput = z.output<typeof BaseUnitSchema>;

/** The dialog's schema: the unit id pattern of its provider, and only pairs that can work. */
export const UnitFormSchema: z.ZodType<UnitOutput, UnitValues> = BaseUnitSchema.superRefine(
  (values, context) => {
    if (!AD_PROVIDER_USES_UNITS[values.provider]) {
      context.addIssue({
        code: 'custom',
        path: ['provider'],
        message: `${providerName(values.provider)} works through campaigns, not ad units.`,
      });
      return;
    }
    if (!providerSupportsFormat(values.provider, values.format)) {
      context.addIssue({
        code: 'custom',
        path: ['format'],
        message: `${providerName(values.provider)} does not serve this kind of ad.`,
      });
    }
    const problem = unitIdProblem(values.provider, values.providerUnitId);
    if (problem !== null) {
      context.addIssue({ code: 'custom', path: ['providerUnitId'], message: problem });
    }
    if (values.format !== 'DISPLAY' && values.placementId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['placementId'],
        message: 'In-game ads need no placement: the game asks for them at its breaks.',
      });
    }
  },
);

const FIRST_PROVIDER: AdProviderKey = UNIT_PROVIDERS[0] ?? 'adsense_display';

export const EMPTY_UNIT: UnitValues = {
  provider: FIRST_PROVIDER,
  format: AD_PROVIDER_FORMATS[FIRST_PROVIDER][0] ?? 'DISPLAY',
  name: '',
  providerUnitId: '',
  placementId: null,
  isEnabled: true,
};

export function unitValuesOf(unit: AdminAdUnit): UnitValues {
  return {
    provider: unit.provider,
    format: unit.format,
    name: unit.name,
    providerUnitId: unit.providerUnitId,
    placementId: unit.placement?.id ?? null,
    isEnabled: unit.isEnabled,
  };
}

export function createUnitBodyOf(values: UnitOutput): CreateAdUnitBody {
  return {
    provider: values.provider,
    format: values.format,
    name: values.name,
    providerUnitId: values.providerUnitId,
    placementId: values.format === 'DISPLAY' ? values.placementId : null,
    isEnabled: values.isEnabled,
  };
}

export function updateUnitBodyOf(values: UnitOutput, unit: AdminAdUnit): UpdateAdUnitBody {
  return {
    name: values.name,
    providerUnitId: values.providerUnitId,
    placementId: values.format === 'DISPLAY' ? values.placementId : null,
    isEnabled: values.isEnabled,
    updatedAt: unit.updatedAt,
  };
}

export const UNIT_PROVIDER_OPTIONS: readonly FieldOption[] = UNIT_PROVIDERS.map((key) => ({
  value: key,
  label: providerName(key),
}));

/** The formats a provider serves: the only ones offered. */
export function formatOptions(provider: AdProviderKey): FieldOption[] {
  return AD_PROVIDER_FORMATS[provider].map((format) => ({
    value: format,
    label: FORMAT_LABELS[format],
  }));
}

/**
 * The placements a unit may fill: only for a display unit, only placements no other unit fills, and only
 * those left empty or filled by the unit's own provider.
 */
export function placementOptions(
  placements: readonly AdminAdPlacement[],
  provider: AdProviderKey,
  format: AdFormat,
  unitId: string | null,
): FieldOption[] {
  if (format !== 'DISPLAY') {
    return [];
  }
  return placements
    .filter(
      (placement) =>
        (placement.unit === null || placement.unit.id === unitId) &&
        (placement.filledBy === null || placement.filledBy === provider),
    )
    .map((placement) => ({ value: placement.id, label: placement.name }));
}
