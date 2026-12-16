'use client';

import Link from 'next/link';
import { useState, type JSX } from 'react';

import {
  AppForm,
  FormSection,
  MultiSelectField,
  NumberField,
  SwitchField,
  useAppForm,
} from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useDeveloperTermsPage,
  useFetchLatestSubmissionsSettings,
  useSaveSubmissionsSettings,
  useSubmissionsSettings,
} from '../api/settings.queries';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';
import {
  GAME_TYPE_OPTIONS,
  SUBMISSIONS_STATE_TEXT,
  SubmissionsFormSchema,
  submissionsStateOf,
  submissionsValuesOf,
  type SubmissionsSettingsGroup,
  type SubmissionsValues,
} from '../lib/submission-settings';

import { SettingsNav } from './games-settings-screen';
import { GroupBody } from './settings-group-body';

const FIELD_LABELS = {
  isOpen: 'Developers can send games',
  allowedGameTypes: 'Game types developers may send',
  maxZipSizeMb: 'Largest game ZIP, in MB',
  maxImageSizeMb: 'Largest image, in MB',
  maxScreenshots: 'Most screenshots',
  maxPerEmailPerDay: 'Submissions per email address in 24 hours',
  unverifiedExpiryHours: 'Unfinished submissions expire after (hours)',
  changesRequestedExpiryDays: 'Submissions waiting for changes expire after (days)',
  rejectedRetentionDays: 'Files of rejected submissions are deleted after (days)',
};

/**
 * Where the developer form stands now (decision 0028 section 3): the saved switch and, for an admin who
 * manages pages, whether the developer terms page is published, with a link to it.
 */
function SubmissionsStatus({ isOpen }: { isOpen: boolean }): JSX.Element {
  const mayManagePages = useCan('pages.manage');
  const terms = useDeveloperTermsPage(mayManagePages);
  let termsPublished: boolean | null = null;
  if (mayManagePages && terms.isSuccess) {
    termsPublished = terms.data?.status === 'PUBLISHED';
  }
  const state = submissionsStateOf(isOpen, termsPublished);
  return (
    <section
      aria-labelledby="submissions-state"
      className="flex flex-col gap-2 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id="submissions-state" className="text-title-small">
        Where submissions stand
      </h2>
      <p className="text-body-sm">{SUBMISSIONS_STATE_TEXT[state]}</p>
      {mayManagePages && terms.isSuccess ? (
        <p className="flex flex-wrap items-center gap-2 text-body-sm">
          {terms.data === null ? (
            <>
              <span>There is no developer terms page yet.</span>
              <Link href={routes.newPage()}>Create it with the slug developer-terms</Link>
            </>
          ) : (
            <>
              <span>Developer terms page:</span>
              <StatusBadge kind="content" status={terms.data.status} />
              <Link href={routes.page(terms.data.id)}>Open the developer terms page</Link>
            </>
          )}
        </p>
      ) : null}
    </section>
  );
}

/** The `submissions` group's form, from the version it loaded. */
function SubmissionsForm({ loaded }: { loaded: SubmissionsSettingsGroup }): JSX.Element {
  const form = useAppForm(SubmissionsFormSchema, submissionsValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveSubmissionsSettings();
  const fetchLatest = useFetchLatestSubmissionsSettings();
  return (
    <AppForm
      form={form}
      label="Submissions settings"
      saveLabel="Save"
      savedMessage={`Submissions settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return submissionsValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(submissionsValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Developer form"
        description="The website’s Submit a game form, where developers send their games for review."
      >
        <SwitchField<SubmissionsValues>
          name="isOpen"
          label="Developers can send games"
          hint="Submissions open only when this is on and the developer terms page is published. When either is missing, the website says the form is closed."
        />
        <MultiSelectField<SubmissionsValues>
          name="allowedGameTypes"
          label="Game types developers may send"
          required
          options={GAME_TYPE_OPTIONS}
          hint="At least one. The form offers only these."
        />
      </FormSection>
      <FormSection title="Files" description="Limits on what one submission may upload.">
        <NumberField<SubmissionsValues>
          name="maxZipSizeMb"
          label="Largest game ZIP, in MB"
          required
          min={1}
          max={5_000}
          step={1}
          hint="From 1 to 5,000."
        />
        <NumberField<SubmissionsValues>
          name="maxImageSizeMb"
          label="Largest image, in MB"
          required
          min={1}
          max={50}
          step={1}
          hint="From 1 to 50. For the icon, the thumbnail and each screenshot."
        />
        <NumberField<SubmissionsValues>
          name="maxScreenshots"
          label="Most screenshots"
          required
          min={0}
          max={20}
          step={1}
          hint="From 0 to 20."
        />
      </FormSection>
      <FormSection
        title="Limits and clean-up"
        description="How often one address may send, and when unfinished or refused submissions go."
      >
        <NumberField<SubmissionsValues>
          name="maxPerEmailPerDay"
          label="Submissions per email address in 24 hours"
          required
          min={1}
          max={100}
          step={1}
          hint="From 1 to 100. Above it, the form asks the developer to try again later."
        />
        <NumberField<SubmissionsValues>
          name="unverifiedExpiryHours"
          label="Unfinished submissions expire after (hours)"
          required
          min={1}
          max={720}
          step={1}
          hint="From 1 to 720. A submission whose email is not confirmed or whose files are not all uploaded expires, and its files are deleted."
        />
        <NumberField<SubmissionsValues>
          name="changesRequestedExpiryDays"
          label="Submissions waiting for changes expire after (days)"
          required
          min={1}
          max={365}
          step={1}
          hint="From 1 to 365. Counted from when you asked for changes."
        />
        <NumberField<SubmissionsValues>
          name="rejectedRetentionDays"
          label="Files of rejected submissions are deleted after (days)"
          required
          min={1}
          max={3_650}
          step={1}
          hint="From 1 to 3,650. Expired submissions follow the same rule."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/submissions` (P6-AD-10). */
export function SubmissionsSettingsScreen(): JSX.Element {
  const query = useSubmissionsSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current="submissions" />
      <GroupBody
        query={query}
        subject="the submissions settings"
        fields={6}
        render={(loaded) => (
          <>
            <SubmissionsStatus isOpen={loaded.values.isOpen} />
            <SubmissionsForm loaded={loaded} />
          </>
        )}
      />
    </div>
  );
}
