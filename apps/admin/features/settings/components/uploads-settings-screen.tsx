'use client';

import { useState, type JSX } from 'react';

import { AppForm, FormSection, NumberField, TextareaField, useAppForm } from '@/components/form';

import {
  useFetchLatestUploadsSettings,
  useSaveUploadsSettings,
  useUploadsSettings,
} from '../api/settings.queries';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';
import {
  MAX_BUILD_MB,
  MAX_MEDIA_MB,
  UPLOADS_FORM_FIELDS,
  UploadsFormSchema,
  uploadsSettingsOf,
  uploadsValuesOf,
  type UploadsSettingsGroup,
  type UploadsValues,
} from '../lib/uploads-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = {
  maxArchiveMb: 'Largest game ZIP (MB)',
  maxExtractedMb: 'Largest build once extracted (MB)',
  maxSingleFileMb: 'Largest single file in a build (MB)',
  maxFileCount: 'Most files in a build',
  maxCompressionRatio: 'Highest compression ratio',
  forbiddenFileExtensions: 'File types a build may never contain',
  maxMediaMb: 'Largest media file (MB)',
  sessionLifetimeHours: 'Unfinished uploads expire after (hours)',
};

/** The `uploads` group's form, from the version it loaded. */
function UploadsForm({ loaded }: { loaded: UploadsSettingsGroup }): JSX.Element {
  const form = useAppForm(UploadsFormSchema, uploadsValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveUploadsSettings();
  const fetchLatest = useFetchLatestUploadsSettings();
  return (
    <AppForm
      form={form}
      label="Game upload settings"
      saveLabel="Save"
      savedMessage="Upload settings saved. New uploads use them at once."
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(uploadsSettingsOf(values), updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error, UPLOADS_FORM_FIELDS);
          });
        setUpdatedAt(saved.updatedAt);
        return uploadsValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(uploadsValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Game builds"
        description="Checked before an upload starts and again while the build is unpacked. A build over a limit is refused with the reason."
      >
        <NumberField<UploadsValues>
          name="maxArchiveMb"
          label="Largest game ZIP (MB)"
          required
          min={1}
          max={MAX_BUILD_MB}
          step={1}
          hint="From 1 to 20,480 (20 GB). 1,024 MB is 1 GB."
        />
        <NumberField<UploadsValues>
          name="maxExtractedMb"
          label="Largest build once extracted (MB)"
          required
          min={1}
          max={MAX_BUILD_MB}
          step={1}
          hint="From 1 to 20,480. All the build’s files together, or a folder upload in all."
        />
        <NumberField<UploadsValues>
          name="maxSingleFileMb"
          label="Largest single file in a build (MB)"
          required
          min={1}
          max={MAX_BUILD_MB}
          step={1}
          hint="From 1 to 20,480, and not above the extracted size."
        />
        <NumberField<UploadsValues>
          name="maxFileCount"
          label="Most files in a build"
          required
          min={1}
          max={100_000}
          step={1}
          hint="From 1 to 100,000."
        />
        <NumberField<UploadsValues>
          name="maxCompressionRatio"
          label="Highest compression ratio"
          required
          min={2}
          max={1_000}
          step={1}
          hint="From 2 to 1,000. A ZIP that unpacks to more than this many times its size is refused as unsafe."
        />
        <TextareaField<UploadsValues>
          name="forbiddenFileExtensions"
          label="File types a build may never contain"
          rows={8}
          hint="One per line, such as .php. Server scripts and programs: a build holding one is refused. Up to 200."
        />
        <NumberField<UploadsValues>
          name="sessionLifetimeHours"
          label="Unfinished uploads expire after (hours)"
          required
          min={1}
          max={168}
          step={1}
          hint="From 1 to 168 (a week). The parts of an upload left unfinished are then deleted."
        />
      </FormSection>
      <FormSection
        title="Media library"
        description="Images and videos uploaded to the media library."
      >
        <NumberField<UploadsValues>
          name="maxMediaMb"
          label="Largest media file (MB)"
          required
          min={1}
          max={MAX_MEDIA_MB}
          step={1}
          hint="From 1 to 1,024."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/uploads` (P7-AD-07). */
export function UploadsSettingsScreen(): JSX.Element {
  const query = useUploadsSettings();
  return (
    <SettingsPage current="uploads">
      <GroupBody
        query={query}
        subject="the upload settings"
        fields={8}
        render={(loaded) => <UploadsForm loaded={loaded} />}
      />
    </SettingsPage>
  );
}
