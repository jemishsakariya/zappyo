'use client';

import type { AdminBrandingSettings } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import { AppForm, FormSection, MediaFormField, useAppForm } from '@/components/form';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useBrandingSettings,
  useFetchLatestBrandingSettings,
  useSaveBrandingSettings,
} from '../api/settings.queries';
import {
  BrandingFormSchema,
  brandingBody,
  brandingValuesOf,
  withBrandingFieldNames,
  type BrandingValues,
} from '../lib/branding-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = { logo: 'Logo', icon: 'Icon', favicon: 'Favicon' };

/** The branding form: three images from the media library, from the version it loaded. */
function BrandingForm({ loaded }: { loaded: AdminBrandingSettings }): JSX.Element {
  const form = useAppForm(BrandingFormSchema, brandingValuesOf(loaded));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveBrandingSettings();
  const fetchLatest = useFetchLatestBrandingSettings();
  return (
    <AppForm
      form={form}
      label="Branding settings"
      saveLabel="Save"
      savedMessage={`Branding saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(brandingBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withBrandingFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return brandingValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(brandingValuesOf(latest));
      }}
    >
      <FormSection
        title="Logo and icons"
        description="Chosen from the media library. Without one, the website uses its built-in Zappyo artwork."
      >
        <MediaFormField<BrandingValues>
          name="logo"
          label="Logo"
          kind="IMAGE"
          hint="The full logo in the header. One file serves both themes, so use one that reads on light and dark."
        />
        <MediaFormField<BrandingValues>
          name="icon"
          label="Icon"
          kind="IMAGE"
          hint="Square, at least 512 × 512 pixels. Used as the app icon and when a shared page has no image."
        />
        <MediaFormField<BrandingValues>
          name="favicon"
          label="Favicon"
          kind="IMAGE"
          hint="Square, at least 48 × 48 pixels. Shown in the browser tab."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/branding` (P7-AD-07; media ids as in decision 0026). */
export function BrandingSettingsScreen(): JSX.Element {
  const query = useBrandingSettings();
  return (
    <SettingsPage current="branding">
      <GroupBody
        query={query}
        subject="the branding settings"
        fields={3}
        render={(loaded) => <BrandingForm loaded={loaded} />}
      />
    </SettingsPage>
  );
}
