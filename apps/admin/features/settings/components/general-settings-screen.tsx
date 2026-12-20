'use client';

import type { Accent, PermissionKey } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';

import { AppForm, FormSection, RadioField, TextField, useAppForm } from '@/components/form';
import { useAdminSession } from '@/components/providers/session-provider';
import { can } from '@/lib/permissions';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useFetchLatestGeneralSettings,
  useGeneralSettings,
  useSaveGeneralSettings,
} from '../api/settings.queries';
import {
  ACCENT_OPTIONS,
  GeneralFormSchema,
  SITE_NAME_MAX,
  TAGLINE_MAX,
  THEME_OPTIONS,
  generalValuesOf,
  type GeneralSettingsGroup,
  type GeneralValues,
} from '../lib/general-settings';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = {
  siteName: 'Site name',
  tagline: 'Tagline',
  defaultTheme: 'Theme for new visitors',
  accent: 'Accent colour',
};

/**
 * A round sample of an accent's fill colour. The colour comes from the same tokens the website uses
 * (`[data-accent=…]` in `tokens.css`); purple has no rule there, so its sample keeps the default purple.
 */
function AccentSample({ accent }: { accent: Accent }): JSX.Element {
  return (
    <span
      data-accent={accent}
      className="block size-5 rounded-pill border border-line bg-acc-fill"
    />
  );
}

const ACCENT_CHOICES = ACCENT_OPTIONS.map((option) => ({
  ...option,
  sample: <AccentSample accent={option.value} />,
}));

/** The `general` group's form, from the version it loaded. */
function GeneralForm({ loaded }: { loaded: GeneralSettingsGroup }): JSX.Element {
  const form = useAppForm(GeneralFormSchema, generalValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveGeneralSettings();
  const fetchLatest = useFetchLatestGeneralSettings();
  return (
    <AppForm
      form={form}
      label="General settings"
      saveLabel="Save"
      savedMessage={`General settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return generalValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(generalValuesOf(latest.values));
      }}
    >
      <FormSection title="Website" description="How the website names itself.">
        <TextField<GeneralValues>
          name="siteName"
          label="Site name"
          required
          autoComplete="off"
          hint={`Up to ${String(SITE_NAME_MAX)} characters. Shown in the header, page titles and emails.`}
        />
        <TextField<GeneralValues>
          name="tagline"
          label="Tagline"
          autoComplete="off"
          hint={`Up to ${String(TAGLINE_MAX)} characters. One short line for the footer, and the description of pages that have none.`}
        />
        <RadioField<GeneralValues>
          name="defaultTheme"
          label="Theme for new visitors"
          options={THEME_OPTIONS}
          hint="A visitor who chose a theme keeps their own."
        />
        <RadioField<GeneralValues>
          name="accent"
          label="Accent colour"
          options={ACCENT_CHOICES}
          hint="The colour of links, buttons and highlights on the website, in both themes. The orange and yellow of the logo stay."
        />
      </FormSection>
    </AppForm>
  );
}

/** Settings that live with the screen they belong to (spec section 21), each shown when it may be opened. */
const SET_ELSEWHERE: readonly {
  label: string;
  text: string;
  href: string;
  permission: PermissionKey;
}[] = [
  {
    label: 'SEO settings',
    text: 'Title templates, default description and image, verification codes.',
    href: routes.seoSettings(),
    permission: 'seo.manage',
  },
  {
    label: 'Ad rules',
    text: 'Where and how often ads show, and test mode.',
    href: routes.adRules(),
    permission: 'ads.manage',
  },
  {
    label: 'Consent',
    text: 'The cookie consent tool and its texts.',
    href: routes.adConsent(),
    permission: 'ads.manage',
  },
  {
    label: 'Navigation',
    text: 'The header, sidebar and footer menus, and the social links.',
    href: routes.navigation(),
    permission: 'navigation.manage',
  },
  {
    label: 'Homepage',
    text: 'The homepage sections and their order.',
    href: routes.homepage(),
    permission: 'homepage.manage',
  },
  {
    label: 'Feature flags',
    text: 'Ratings, favourites and game reports, on or off.',
    href: routes.featureFlags(),
    permission: 'settings.manage',
  },
];

function SettingsElsewhere(): JSX.Element | null {
  const granted = useAdminSession().permissions;
  const shown = SET_ELSEWHERE.filter((item) => can(granted, item.permission));
  if (shown.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="settings-elsewhere"
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id="settings-elsewhere" className="text-title-small">
        Set on other screens
      </h2>
      <ul className="flex flex-col gap-2 text-body-sm">
        {shown.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="font-semibold text-acc underline underline-offset-2">
              {item.label}
            </Link>{' '}
            <span className="text-mute">{item.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `/system/settings/general` (P7-AD-07). */
export function GeneralSettingsScreen(): JSX.Element {
  const query = useGeneralSettings();
  return (
    <SettingsPage current="general">
      <GroupBody
        query={query}
        subject="the general settings"
        fields={4}
        render={(loaded) => <GeneralForm loaded={loaded} />}
      />
      <SettingsElsewhere />
    </SettingsPage>
  );
}
