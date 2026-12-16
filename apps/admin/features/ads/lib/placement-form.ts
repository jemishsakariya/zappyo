import {
  AD_PROVIDER_KEYS,
  AdDeviceSchema,
  AdPageTypeSchema,
  AdPlacementKeySchema,
  AdProviderKeySchema,
  CUSTOM_PLACEMENT_PAGE_TYPES,
  providerSupportsFormat,
  type AdminAdPlacement,
  type AdminAdProvider,
  type AdProviderKey,
  type CreateAdPlacementBody,
  type UpdateAdPlacementBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { FieldOption } from '@/components/form';

import { providerName } from './ad-labels';

/*
 * The placement dialog (P5-AD-03, `/ads/placements`). The six placements of the website keep their key
 * and may only narrow their page types; an admin's own placements are for the homepage only (decision
 * 0027 point 3). What fills a placement is a provider that serves display ads and is on.
 */

function dimension(what: string) {
  return z
    .number({ message: `Enter the ${what} in pixels.` })
    .int(`Enter the ${what} in whole pixels.`)
    .min(1, `The ${what} must be at least 1 pixel.`)
    .max(2_000, `The ${what} must be at most 2,000 pixels.`);
}

const BasePlacementSchema = z.object({
  key: z.string(),
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  description: z.string().trim().max(300, 'Use at most 300 characters.'),
  pageTypes: z.array(AdPageTypeSchema).min(1, 'Choose at least one page type.'),
  devices: z.array(AdDeviceSchema).min(1, 'Choose at least one device.'),
  desktopWidth: dimension('width on tablets and computers'),
  desktopHeight: dimension('height on tablets and computers'),
  phoneWidth: dimension('width on phones'),
  phoneHeight: dimension('height on phones'),
  filledBy: AdProviderKeySchema.nullable(),
  isEnabled: z.boolean(),
});

export type PlacementValues = z.input<typeof BasePlacementSchema>;
export type PlacementOutput = z.output<typeof BasePlacementSchema>;

/** The providers that can fill a placement: those that serve display ads. */
export const DISPLAY_PROVIDERS: readonly AdProviderKey[] = AD_PROVIDER_KEYS.filter((key) =>
  providerSupportsFormat(key, 'DISPLAY'),
);

/** "AdSense display is off": a provider that is off cannot be chosen to fill a placement. */
export function providerOffMessage(key: AdProviderKey): string {
  return `${providerName(key)} is off. Turn it on in Ad providers first, or choose another.`;
}

/**
 * The dialog's schema. `isNew` checks the key; a provider that is off cannot be chosen, unless it already
 * filled the placement (saving its other fields stays possible).
 */
export function placementFormSchema({
  isNew,
  enabledProviders,
  savedFilledBy,
}: {
  isNew: boolean;
  enabledProviders: ReadonlySet<AdProviderKey>;
  savedFilledBy: AdProviderKey | null;
}): z.ZodType<PlacementOutput, PlacementValues> {
  return BasePlacementSchema.superRefine((values, context) => {
    if (isNew && !AdPlacementKeySchema.safeParse(values.key).success) {
      context.addIssue({
        code: 'custom',
        path: ['key'],
        message:
          'Use 2 to 63 lower-case letters, digits and underscores, starting with a letter, such as home_banner_2.',
      });
    }
    const { filledBy } = values;
    if (filledBy !== null && filledBy !== savedFilledBy && !enabledProviders.has(filledBy)) {
      context.addIssue({
        code: 'custom',
        path: ['filledBy'],
        message: providerOffMessage(filledBy),
      });
    }
  });
}

/** The values of a new homepage placement. */
export const EMPTY_PLACEMENT: PlacementValues = {
  key: '',
  name: '',
  description: '',
  pageTypes: [...CUSTOM_PLACEMENT_PAGE_TYPES],
  devices: ['DESKTOP', 'PHONE'],
  desktopWidth: 728,
  desktopHeight: 90,
  phoneWidth: 320,
  phoneHeight: 100,
  filledBy: null,
  isEnabled: false,
};

export function placementValuesOf(placement: AdminAdPlacement): PlacementValues {
  return {
    key: placement.key,
    name: placement.name,
    description: placement.description,
    pageTypes: [...placement.pageTypes],
    devices: [...placement.devices],
    desktopWidth: placement.sizes.desktop.width,
    desktopHeight: placement.sizes.desktop.height,
    phoneWidth: placement.sizes.phone.width,
    phoneHeight: placement.sizes.phone.height,
    filledBy: placement.filledBy,
    isEnabled: placement.isEnabled,
  };
}

function sizesOf(values: PlacementOutput): CreateAdPlacementBody['sizes'] {
  return {
    desktop: { width: values.desktopWidth, height: values.desktopHeight },
    phone: { width: values.phoneWidth, height: values.phoneHeight },
  };
}

/** A new placement: the homepage only, so no page types are sent. */
export function createPlacementBodyOf(values: PlacementOutput): CreateAdPlacementBody {
  return {
    key: values.key.trim(),
    name: values.name,
    description: values.description,
    devices: values.devices,
    sizes: sizesOf(values),
    filledBy: values.filledBy,
    isEnabled: values.isEnabled,
  };
}

/** Every field of the dialog, from the version it opened with. */
export function updatePlacementBodyOf(
  values: PlacementOutput,
  placement: AdminAdPlacement,
): UpdateAdPlacementBody {
  return {
    name: values.name,
    description: values.description,
    pageTypes: values.pageTypes,
    devices: values.devices,
    sizes: sizesOf(values),
    filledBy: values.filledBy,
    isEnabled: values.isEnabled,
    updatedAt: placement.updatedAt,
  };
}

/** The choices of "Filled by": every display provider; one that is off is shown but cannot be chosen. */
export function fillerOptions(
  providers: readonly AdminAdProvider[],
  savedFilledBy: AdProviderKey | null,
): FieldOption[] {
  return DISPLAY_PROVIDERS.map((key) => {
    const isOn = providers.some((provider) => provider.key === key && provider.isEnabled);
    return {
      value: key,
      label: isOn ? providerName(key) : `${providerName(key)} (off)`,
      disabled: !isOn && key !== savedFilledBy,
    };
  });
}

/** What fills a placement now, in words for the table. */
export function fillerText(placement: AdminAdPlacement): string {
  if (placement.filledBy === null) {
    return 'Nothing yet';
  }
  const name = providerName(placement.filledBy);
  if (placement.filledBy === 'internal_promo') {
    const running = placement.runningCampaigns;
    return `${name} · ${running === 1 ? '1 campaign running' : `${running} campaigns running`}`;
  }
  return placement.unit === null
    ? `${name} · no ad unit linked`
    : `${name} · ${placement.unit.name}`;
}
