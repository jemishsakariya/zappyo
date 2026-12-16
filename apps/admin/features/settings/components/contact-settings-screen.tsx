'use client';

import { useState, type JSX } from 'react';

import { AppForm, FormSection, useAppForm } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useContactSettings,
  useFetchLatestContactSettings,
  useSaveContactSettings,
} from '../api/settings.queries';
import {
  ContactFormSchema,
  contactValuesOf,
  inquiryTypesText,
  type ContactSettingsGroup,
} from '../lib/contact-settings';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';

import { SettingsNav } from './games-settings-screen';
import { InquiryTypesEditor } from './inquiry-types-editor';
import { GroupBody } from './settings-group-body';

/** The `contact` group's form, from the version it loaded. */
function ContactForm({ loaded }: { loaded: ContactSettingsGroup }): JSX.Element {
  const form = useAppForm(ContactFormSchema, contactValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveContactSettings();
  const fetchLatest = useFetchLatestContactSettings();
  return (
    <AppForm
      form={form}
      label="Contact form settings"
      saveLabel="Save"
      savedMessage={`Contact form settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={{ inquiryTypes: 'Inquiry types' }}
      valueText={inquiryTypesText}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return contactValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(contactValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Inquiry types"
        description="What a visitor chooses first on the website’s contact form. The contact inbox shows it with each message."
      >
        <InquiryTypesEditor />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/contact` (P6-AD-10). */
export function ContactSettingsScreen(): JSX.Element {
  const query = useContactSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current="contact" />
      <GroupBody
        query={query}
        subject="the contact form settings"
        fields={4}
        render={(loaded) => <ContactForm loaded={loaded} />}
      />
    </div>
  );
}
