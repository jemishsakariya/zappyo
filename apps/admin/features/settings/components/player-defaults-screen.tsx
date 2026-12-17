'use client';

import { LOADING_TIMEOUT_SECONDS } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import {
  AppForm,
  CheckboxField,
  FormSection,
  NumberField,
  SelectField,
  TextField,
  useAppForm,
} from '@/components/form';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useFetchLatestGamesSettings,
  useGamesSettings,
  useSaveGamesSettings,
} from '../api/settings.queries';
import type { GamesSettingsGroup } from '../lib/games-settings';
import {
  ORIENTATION_OPTIONS,
  PlayerDefaultsFormSchema,
  playerDefaultsBody,
  playerDefaultsValuesOf,
  type PlayerDefaultsValues,
} from '../lib/player-defaults';
import { withFormFieldNames } from '../lib/player-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = {
  aspectRatio: 'Aspect ratio',
  orientation: 'Orientation',
  isFullscreenAllowed: 'Fullscreen allowed',
  loadingTimeoutSeconds: 'Loading time limit (seconds)',
};

/** The API names these fields `values.playerDefaults.<field>`; the form calls them `<field>`. */
const FORM_FIELDS = Object.fromEntries(
  Object.keys(FIELD_LABELS).map((field) => [`playerDefaults.${field}`, field]),
);

/** The player defaults form; the rest of the `games` group goes back as it was loaded. */
function PlayerDefaultsForm({ loaded }: { loaded: GamesSettingsGroup }): JSX.Element {
  const form = useAppForm(PlayerDefaultsFormSchema, playerDefaultsValuesOf(loaded.values));
  // The version the form started from, then each saved one: its other fields and `updatedAt` go back.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveGamesSettings();
  const fetchLatest = useFetchLatestGamesSettings();
  return (
    <AppForm
      form={form}
      label="Player defaults"
      saveLabel="Save"
      savedMessage={`Player defaults saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(playerDefaultsBody(current.values, values, current.updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error, FORM_FIELDS);
          });
        setCurrent(saved);
        return playerDefaultsValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setCurrent(latest);
        form.reset(playerDefaultsValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Default player behaviour"
        description="Used for a game whose own Game configuration does not set these. A game’s own settings always win."
      >
        <TextField<PlayerDefaultsValues>
          name="aspectRatio"
          label="Aspect ratio"
          required
          autoComplete="off"
          hint="Width:height of the game’s frame, for example 16:9 or 9:16."
        />
        <SelectField<PlayerDefaultsValues>
          name="orientation"
          label="Orientation"
          options={ORIENTATION_OPTIONS}
          hint="On a phone held the other way, players are asked to turn it."
        />
        <CheckboxField<PlayerDefaultsValues>
          name="isFullscreenAllowed"
          label="Fullscreen allowed"
        />
        <NumberField<PlayerDefaultsValues>
          name="loadingTimeoutSeconds"
          label="Loading time limit (seconds)"
          required
          min={LOADING_TIMEOUT_SECONDS.min}
          max={LOADING_TIMEOUT_SECONDS.max}
          step={1}
          hint={`From ${String(LOADING_TIMEOUT_SECONDS.min)} to ${String(LOADING_TIMEOUT_SECONDS.max)}. After this the player says the game did not load and offers to try again.`}
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/player-defaults` (P7-AD-07; `games.playerDefaults`, decision 0030 section 7). */
export function PlayerDefaultsScreen(): JSX.Element {
  const query = useGamesSettings();
  return (
    <SettingsPage current="player-defaults">
      <GroupBody
        query={query}
        subject="the player defaults"
        fields={4}
        render={(loaded) => <PlayerDefaultsForm loaded={loaded} />}
      />
    </SettingsPage>
  );
}
