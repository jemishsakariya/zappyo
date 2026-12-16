import {
  AD_PROVIDER_PUBLIC_CONFIG,
  AD_PROVIDER_SECRET_FIELDS,
  missingProviderFields,
  type AdminAdProvider,
  type AdProviderKey,
  type UpdateAdProviderBody,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The provider form (P5-AD-02, `/ads/providers/[providerId]`): each provider's typed fields, checked with
 * that provider's own schema from `@zappyo/validation` (kyp/adminpanel/security.md section 9: identifiers
 * only, never a snippet). Secrets are write-only: the form starts them empty, an empty box keeps the saved
 * value, and nothing secret is ever read back.
 */

/** One public field of a provider's form. */
export type ProviderFieldSpec = {
  name: string;
  label: string;
  hint: string;
  placeholder: string;
};

/** One secret field of a provider's form. */
export type ProviderSecretSpec = { name: string; label: string; hint: string };

const PUBLISHER_ID: ProviderFieldSpec = {
  name: 'publisherId',
  label: 'Publisher id',
  placeholder: 'ca-pub-0000000000000000',
  hint: 'From AdSense, Account, Account information: ca-pub- and 16 digits. Needed before the provider can be turned on.',
};

/** Each provider's public fields, in the order of the form. The names are its schema's keys. */
export const PROVIDER_FIELDS: Readonly<Record<AdProviderKey, readonly ProviderFieldSpec[]>> = {
  internal_promo: [],
  adsense_display: [PUBLISHER_ID],
  h5_games_ads: [
    {
      ...PUBLISHER_ID,
      hint: 'The same AdSense account as the display ads: ca-pub- and 16 digits. Needed before the provider can be turned on.',
    },
    {
      name: 'adChannelId',
      label: 'Custom channel id',
      placeholder: '1234567890',
      hint: 'Optional. An AdSense custom channel, so in-game earnings show on their own in AdSense.',
    },
  ],
};

const SECRET_LABELS: Readonly<Record<string, Omit<ProviderSecretSpec, 'name'>>> = {
  reportingRefreshToken: {
    label: 'Reporting access token',
    hint: 'Lets Zappyo read the AdSense reports. Only needed after Google approves the site.',
  },
};

/** Each provider's secret fields, from `AD_PROVIDER_SECRET_FIELDS`. */
export function secretFieldsOf(key: AdProviderKey): ProviderSecretSpec[] {
  return AD_PROVIDER_SECRET_FIELDS[key].map((name) => ({
    name,
    label: SECRET_LABELS[name]?.label ?? name,
    hint: SECRET_LABELS[name]?.hint ?? '',
  }));
}

/** The label of a public field, for the "fill in these first" list. */
export function fieldLabelOf(key: AdProviderKey, name: string): string {
  return PROVIDER_FIELDS[key].find((field) => field.name === name)?.label ?? name;
}

/** "Fill in the publisher id first": what an admin reads when a provider cannot be turned on yet. */
export function missingFieldsMessage(key: AdProviderKey, missing: readonly string[]): string {
  const labels = missing.map((name) => fieldLabelOf(key, name).toLowerCase());
  return `Fill in the ${labels.join(' and the ')} first: the provider cannot be turned on without ${
    missing.length === 1 ? 'it' : 'them'
  }.`;
}

/** The values the form edits: every field as text, every secret as the replacement typed (or empty). */
export type ProviderFormValues = {
  isEnabled: boolean;
  publicConfig: Record<string, string>;
  secrets: Record<string, string>;
};

/** The provider's public values as stored: an empty box is `null`. */
export function publicConfigOf(
  key: AdProviderKey,
  values: Readonly<Record<string, string>>,
): Record<string, string | null> {
  return Object.fromEntries(
    PROVIDER_FIELDS[key].map(({ name }) => {
      const value = (values[name] ?? '').trim();
      return [name, value === '' ? null : value];
    }),
  );
}

/**
 * The form's schema for one provider: its public values checked by the provider's own schema, and
 * switching on refused while a required field is empty, with the list of what is missing.
 */
export function providerFormSchema(
  key: AdProviderKey,
): z.ZodType<ProviderFormValues, ProviderFormValues> {
  const configSchema: z.ZodType = AD_PROVIDER_PUBLIC_CONFIG[key];
  return z
    .object({
      isEnabled: z.boolean(),
      publicConfig: z.record(z.string(), z.string()),
      secrets: z.record(z.string(), z.string()),
    })
    .superRefine((values, context) => {
      const config = publicConfigOf(key, values.publicConfig);
      const parsed = configSchema.safeParse(config);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          context.addIssue({
            code: 'custom',
            message: issue.message,
            path: ['publicConfig', ...issue.path.map(String)],
          });
        }
      }
      const missing = missingProviderFields(key, config);
      if (values.isEnabled && missing.length > 0) {
        context.addIssue({
          code: 'custom',
          message: missingFieldsMessage(key, missing),
          path: ['isEnabled'],
        });
      }
    });
}

/** The form's values for a saved provider: secrets start empty (a saved secret is never read back). */
export function providerValuesOf(provider: AdminAdProvider): ProviderFormValues {
  const publicConfig: Record<string, string> = {};
  for (const { name } of PROVIDER_FIELDS[provider.key]) {
    const value = provider.publicConfig[name];
    publicConfig[name] = typeof value === 'string' ? value : '';
  }
  const secrets: Record<string, string> = {};
  for (const name of AD_PROVIDER_SECRET_FIELDS[provider.key]) {
    secrets[name] = '';
  }
  return { isEnabled: provider.isEnabled, publicConfig, secrets };
}

/** The save body: the switch, every public value, and only the secrets typed (the others are kept). */
export function providerBodyOf(
  provider: AdminAdProvider,
  values: ProviderFormValues,
): UpdateAdProviderBody {
  const secrets = Object.fromEntries(
    Object.entries(values.secrets)
      .map(([name, value]): [string, string] => [name, value.trim()])
      .filter(([, value]) => value !== ''),
  );
  return {
    isEnabled: values.isEnabled,
    publicConfig: publicConfigOf(provider.key, values.publicConfig),
    ...(Object.keys(secrets).length === 0 ? {} : { secrets }),
    updatedAt: provider.updatedAt,
  };
}
