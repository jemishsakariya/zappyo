'use client';

import { AD_PROVIDER_USES_UNITS, type AdminAdProvider } from '@zappyo/validation';
import Link from 'next/link';
import { useMemo, useState, type JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  conflictAsFieldError,
  FormSection,
  SwitchField,
  TextField,
  useAppForm,
} from '@/components/form';
import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageHeader } from '@/components/layout/page-header';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import { useAdProviders, useFetchLatestAdProviders, useSaveAdProvider } from '../api/ads.queries';
import {
  PROVIDER_FIELDS,
  providerBodyOf,
  providerFormSchema,
  providerValuesOf,
  secretFieldsOf,
  type ProviderFormValues,
} from '../lib/provider-form';

import { SavedSecretField } from './saved-secret-field';

function ProviderForm({ loaded }: { loaded: AdminAdProvider }): JSX.Element {
  const form = useAppForm(providerFormSchema(loaded.key), providerValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveAdProvider();
  const fetchLatest = useFetchLatestAdProviders();
  const fields = PROVIDER_FIELDS[loaded.key];
  const secrets = secretFieldsOf(loaded.key);
  const fieldLabels: Record<string, string> = {
    isEnabled: 'Turned on',
    ...Object.fromEntries(fields.map(({ name, label }) => [`publicConfig.${name}`, label])),
  };

  return (
    <AppForm
      form={form}
      label={`${loaded.name} settings`}
      savedMessage={`${loaded.name} saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={fieldLabels}
      // A secret is never listed among the changes to copy.
      valueText={(name) => (name.startsWith('secrets.') ? 'a new value (hidden)' : undefined)}
      onSave={async (values) => {
        const saved = await save(current.id, providerBodyOf(current, values)).catch(
          (error: unknown) => {
            // A required field another admin emptied meanwhile (`422 AD_PROVIDER_INCOMPLETE`).
            throw conflictAsFieldError(error, 'isEnabled', 'AD_PROVIDER_INCOMPLETE');
          },
        );
        setCurrent(saved);
        return providerValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = (await fetchLatest()).find((provider) => provider.id === current.id);
        if (latest !== undefined) {
          setCurrent(latest);
          form.reset(providerValuesOf(latest));
        }
      }}
    >
      <FormSection
        title="Provider"
        description={
          loaded.needsApproval
            ? 'Real ads show only after Google approves the site. Test mode, in Ad rules, shows test ads in every slot instead of real ones.'
            : 'Our own promotions and direct sponsorships. Test mode, in Ad rules, shows test ads in every slot instead.'
        }
      >
        <SwitchField<ProviderFormValues>
          name="isEnabled"
          label="Turned on"
          hint="While off, this provider fills no slot and no game break."
        />
      </FormSection>

      {fields.length === 0 ? (
        <FormSection
          title="Identifiers"
          description="Internal promotions need no ids: they show the campaigns you add."
        >
          <p className="text-body-sm">
            <Link href={routes.adCampaigns()}>Add or change campaigns</Link>
          </p>
        </FormSection>
      ) : (
        <FormSection
          title="Identifiers"
          description="Only the ids Google shows: Zappyo writes the ad code itself, so no snippet is ever pasted here."
        >
          {fields.map((field) => (
            <TextField<ProviderFormValues>
              key={field.name}
              name={`publicConfig.${field.name}`}
              label={field.label}
              hint={field.hint}
              placeholder={field.placeholder}
              autoComplete="off"
            />
          ))}
          {AD_PROVIDER_USES_UNITS[loaded.key] ? (
            <p className="text-body-sm text-mute">
              Its ad unit ids are on <Link href={routes.adUnits()}>Ad units</Link>.
            </p>
          ) : null}
        </FormSection>
      )}

      {secrets.length === 0 ? null : (
        <FormSection
          title="Secret access"
          description="Saved encrypted. Once saved, a value is never shown again: you can only replace it."
        >
          {secrets.map((secret) => (
            <SavedSecretField
              // A new version starts the field again: "Saved" after a new value was sent.
              key={`${secret.name}-${current.updatedAt}`}
              secret={secret.name}
              label={secret.label}
              hint={secret.hint}
              isSet={current.secrets[secret.name]?.isSet === true}
            />
          ))}
        </FormSection>
      )}
    </AppForm>
  );
}

/** `/ads/providers/[providerId]` (P5-AD-02): one provider's switch, ids and secrets, for `ads.manage`. */
export function AdProviderSettingsScreen({ providerId }: { providerId: string }): JSX.Element {
  const query = useAdProviders();
  const provider = query.data?.find((item) => item.id === providerId);
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the provider">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the provider"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else if (provider === undefined) {
    body = (
      <p className="text-body-sm">
        This provider does not exist. <Link href={routes.adProviders()}>See the providers</Link>.
      </p>
    );
  } else {
    body = <ProviderForm key={provider.id} loaded={provider} />;
  }
  const title = provider?.name ?? 'Ad provider';
  // Kept while the title stays, so the trail is set once (PageBreadcrumbs).
  const crumbs = useMemo(() => [{ label: title }], [title]);
  return (
    <div className="flex flex-col gap-6">
      <PageBreadcrumbs items={crumbs} />
      <PageHeader title={title} description="Its ids, its secret access and whether it is on." />
      {body}
    </div>
  );
}
