'use client';

import { cn } from '@zappyo/ui';
import Link from 'next/link';
import { useState, type JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { AppForm, FormSection, NumberField, TextareaField, useAppForm } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { routes, type SettingsGroup } from '@/lib/routes';

import {
  useFetchLatestGamesSettings,
  useGamesSettings,
  useSaveGamesSettings,
} from '../api/settings.queries';
import {
  GamesSettingsFormSchema,
  gamesSettingsBody,
  gamesSettingsValuesOf,
  type GamesSettingsGroup,
  type GamesSettingsValues,
} from '../lib/games-settings';
import { withFormFieldNames } from '../lib/player-settings';

/** The settings sections, in the order of the sub-navigation (P7-AD-07 completes the list). */
const SETTINGS_SECTIONS: readonly { group: SettingsGroup; label: string }[] = [
  { group: 'general', label: 'General' },
  { group: 'branding', label: 'Branding' },
  { group: 'maintenance', label: 'Maintenance' },
  { group: 'games', label: 'Games' },
  { group: 'player-defaults', label: 'Player defaults' },
  { group: 'uploads', label: 'Game uploads' },
  { group: 'players', label: 'Players' },
  { group: 'submissions', label: 'Submissions' },
  { group: 'email', label: 'Email' },
  { group: 'contact', label: 'Contact form' },
  { group: 'analytics', label: 'Analytics' },
];

/** The settings sub-navigation: one link per group, the open one marked. */
export function SettingsNav({ current }: { current: SettingsGroup }): JSX.Element {
  return (
    <nav aria-label="Settings sections" className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-1">
        {SETTINGS_SECTIONS.map((section) => {
          const isCurrent = section.group === current;
          return (
            <li key={section.group}>
              <Link
                href={routes.settingsGroup(section.group)}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'inline-flex h-10 items-center border-b-2 px-3 text-body-sm font-medium',
                  isCurrent
                    ? 'border-acc text-ink'
                    : 'border-transparent text-mute hover:border-line hover:text-ink',
                )}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const FIELD_LABELS = {
  trustedExternalDomains: 'Trusted external domains',
  keptInactiveBuilds: 'Inactive versions kept per game',
  inactiveBuildMinAgeDays: 'Only delete versions older than',
};

/** The Games group's form, from the version it loaded. */
function GamesSettingsForm({ loaded }: { loaded: GamesSettingsGroup }): JSX.Element {
  const form = useAppForm(GamesSettingsFormSchema, gamesSettingsValuesOf(loaded.values));
  // The version the form started from, then each saved one: its `updatedAt` and player defaults go back.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveGamesSettings();
  const fetchLatest = useFetchLatestGamesSettings();

  return (
    <AppForm
      form={form}
      label="Games settings"
      saveLabel="Save"
      savedMessage="Games settings saved"
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(gamesSettingsBody(values, current.values, current.updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setCurrent(saved);
        return gamesSettingsValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setCurrent(latest);
        form.reset(gamesSettingsValuesOf(latest.values));
      }}
    >
      <FormSection
        title="External games"
        description="An external game can only come from a domain on this list, or one of its subdomains."
      >
        <TextareaField<GamesSettingsValues>
          name="trustedExternalDomains"
          label="Trusted external domains"
          rows={8}
          hint="One domain per line, such as gamezop.com, without https:// or a path. Up to 200. An added domain can take up to five minutes to work on the website, and a removed one stops being shown within five minutes."
        />
      </FormSection>
      <FormSection
        title="Old versions"
        description="The active version is never deleted. Older versions beyond these limits lose their files every night."
      >
        <NumberField<GamesSettingsValues>
          name="keptInactiveBuilds"
          label="Inactive versions kept per game"
          required
          min={1}
          max={50}
          step={1}
          hint="From 1 to 50. These stay ready to roll back to."
        />
        <NumberField<GamesSettingsValues>
          name="inactiveBuildMinAgeDays"
          label="Only delete versions older than (days)"
          required
          min={0}
          max={365}
          step={1}
          hint="From 0 to 365. A version newer than this is kept, whatever the count."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/games` (P2-AD-26). */
export function GamesSettingsScreen(): JSX.Element {
  const query = useGamesSettings();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the games settings">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the games settings"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    // No new key when a refetch brings someone else's save: the form keeps the version it loaded and the
    // stale-update dialog handles the rest.
    body = <GamesSettingsForm loaded={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current="games" />
      {body}
    </div>
  );
}
