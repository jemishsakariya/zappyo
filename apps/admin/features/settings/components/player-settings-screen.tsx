'use client';

import { useState, type JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { AppForm, FormSection, NumberField, SwitchField, useAppForm } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useFetchLatestPlayerSettings,
  useFetchLatestRegistrationSettings,
  usePlayerSettings,
  useRegistrationSettings,
  useSavePlayerSettings,
  useSaveRegistrationSettings,
} from '../api/settings.queries';
import {
  PlayerFormSchema,
  RegistrationFormSchema,
  playerValuesOf,
  registrationValuesOf,
  settingsBody,
  withFormFieldNames,
  type PlayerSettingsGroup,
  type PlayerValues,
  type RegistrationSettingsGroup,
  type RegistrationValues,
} from '../lib/player-settings';

import { SettingsNav } from './games-settings-screen';

/** The `registration` group's form, from the version it loaded. */
function RegistrationForm({ loaded }: { loaded: RegistrationSettingsGroup }): JSX.Element {
  const form = useAppForm(RegistrationFormSchema, registrationValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveRegistrationSettings();
  const fetchLatest = useFetchLatestRegistrationSettings();
  return (
    <AppForm
      form={form}
      label="Registration settings"
      saveLabel="Save"
      savedMessage={`Registration settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={{ isOpen: 'Visitors can create accounts' }}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return registrationValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(registrationValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Registration"
        description="Player accounts keep favorites, recently played games and saved progress across devices."
      >
        <SwitchField<RegistrationValues>
          name="isOpen"
          label="Visitors can create accounts"
          hint="When off, the website hides Sign up; players who already have an account can still log in."
        />
      </FormSection>
    </AppForm>
  );
}

/** The `player` group's form, from the version it loaded. */
function PlayerForm({ loaded }: { loaded: PlayerSettingsGroup }): JSX.Element {
  const form = useAppForm(PlayerFormSchema, playerValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSavePlayerSettings();
  const fetchLatest = useFetchLatestPlayerSettings();
  return (
    <AppForm
      form={form}
      label="Player settings"
      saveLabel="Save"
      savedMessage={`Player settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={{
        ratingMinimumVotes: 'Show a game’s rating from this many votes',
        progressMaxBytes: 'Largest saved game progress, in bytes',
      }}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return playerValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(playerValuesOf(latest.values));
      }}
    >
      <FormSection title="Ratings and saved games">
        <NumberField<PlayerValues>
          name="ratingMinimumVotes"
          label="Show a game’s rating from this many votes"
          required
          min={0}
          max={10_000}
          step={1}
          hint="From 0 to 10,000. Below it, a game shows no rating yet. 0 shows it from the first vote."
        />
        <NumberField<PlayerValues>
          name="progressMaxBytes"
          label="Largest saved game progress, in bytes"
          required
          min={1024}
          max={16_384}
          step={1}
          hint="From 1,024 to 16,384. A game's save above this size is refused."
        />
      </FormSection>
    </AppForm>
  );
}

/** One group's form, or its loading and error states. */
function GroupBody<Group>({
  query,
  subject,
  render,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: Error | null;
    data: Group | undefined;
    refetch: () => Promise<unknown>;
  };
  subject: string;
  render: (loaded: Group) => JSX.Element;
}): JSX.Element {
  if (query.isPending) {
    return (
      <LoadingRegion label={`Loading ${subject}`}>
        <FormSkeleton fields={2} />
      </LoadingRegion>
    );
  }
  if (query.isError || query.data === undefined) {
    return (
      <LoadErrorState
        subject={subject}
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  return render(query.data);
}

/** `/system/settings/players` (P3-AD-10): registration, and the rating and saved-progress limits. */
export function PlayerSettingsScreen(): JSX.Element {
  const registration = useRegistrationSettings();
  const player = usePlayerSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current="players" />
      <GroupBody
        query={registration}
        subject="the registration settings"
        render={(loaded) => <RegistrationForm loaded={loaded} />}
      />
      <GroupBody
        query={player}
        subject="the player settings"
        render={(loaded) => <PlayerForm loaded={loaded} />}
      />
    </div>
  );
}
