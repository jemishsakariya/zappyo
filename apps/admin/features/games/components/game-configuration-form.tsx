'use client';

import {
  UpdateGameBodySchema,
  type AdminGame,
  type GameStatus,
  type RuntimeConfig,
  type UpdateGameBody,
} from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { z } from 'zod';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  CheckboxField,
  FormSection,
  MultiSelectField,
  NumberField,
  RadioField,
  SelectField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { routes } from '@/lib/routes';
import { savedMessageFor } from '@/lib/public-site';

import {
  useFetchLatestGame,
  useFetchLatestRuntimeConfig,
  useRuntimeConfig,
  useSaveRuntimeConfig,
  useUpdateGame,
} from '../api/games.queries';
import {
  DEVICE_OPTIONS,
  ENGINE_OPTIONS,
  ORIENTATION_OPTIONS,
  PERMISSION_OPTIONS,
  PlayerSettingsFormSchema,
  playerSettingsBody,
  playerSettingsOf,
  SANDBOX_FLAG_OPTIONS,
  SDK_CAPABILITY_OPTIONS,
  type PlayerSettingsOutput,
  type PlayerSettingsValues,
} from '../lib/game-configuration';
import { GAME_TYPE_LABELS } from '../lib/game-labels';
import { INTEGRATION_METHOD_OPTIONS } from '../lib/new-game';
import { ExternalUrlCheck } from './external-url-check';
import { useGameEditor } from './game-editor-shell';

// ── How the game is added ─────────────────────────────────────────────────────────────────────────────

const fields = UpdateGameBodySchema.shape;

/** The game's own settings on this tab (`PATCH /games/{id}`). `gameType: null` is the detected engine. */
export const GameSetupFormSchema = z.object({
  integrationMethod: fields.integrationMethod.unwrap(),
  supportedDevices: fields.supportedDevices.unwrap(),
  gameType: fields.gameType.unwrap(),
});

type SetupValues = z.input<typeof GameSetupFormSchema>;
type SetupOutput = z.output<typeof GameSetupFormSchema>;

const SETUP_LABELS = {
  integrationMethod: 'How the game is added',
  supportedDevices: 'Supported devices',
  gameType: 'Engine',
};

/** While a game is live or about to be, how it is added stays as it is (the API refuses a change). */
const METHOD_LOCKED: readonly GameStatus[] = ['PUBLISHED', 'SCHEDULED'];

/** An uploaded game with an active version: its engine can be chosen. */
function hasEngineChoice(game: AdminGame): boolean {
  return game.integrationMethod !== 'EXTERNAL_URL' && game.activeBuild !== null;
}

/** The form's values: the engine is `null` while the game uses the one found in its active version. */
export function setupValuesOf(game: AdminGame): SetupValues {
  const detected = game.activeBuild?.detectedGameType ?? null;
  return {
    integrationMethod: game.integrationMethod,
    supportedDevices: game.supportedDevices,
    gameType: game.gameType === detected ? null : game.gameType,
  };
}

/** The save body; the engine only when the game has a version to set it on. */
export function setupBody(values: SetupOutput, game: AdminGame, updatedAt: string): UpdateGameBody {
  return {
    integrationMethod: values.integrationMethod,
    supportedDevices: values.supportedDevices,
    ...(hasEngineChoice(game) ? { gameType: values.gameType } : {}),
    updatedAt,
  };
}

/** What the active version is, for an uploaded game: the engine is chosen in the form below it. */
function ActiveVersion({ game }: { game: AdminGame }): JSX.Element {
  const build = game.activeBuild;
  if (build === null) {
    return (
      <p className="text-body-sm text-mute">
        No version is active yet. The engine and the entry point come from the version you{' '}
        <Link href={routes.gameTab(game.id, 'builds')} className="text-acc underline">
          upload on the Builds tab
        </Link>
        .
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
      <dt className="text-mute">Active version</dt>
      <dd>Version {build.versionNumber}</dd>
      <dt className="text-mute">Entry point</dt>
      <dd>
        <span className="break-all">{build.entryPoint ?? 'Not set'}</span>
        <span className="block text-mute">
          Chosen when the version was processed. To use another file, upload a new version.
        </span>
      </dd>
      <dt className="text-mute">Engine found</dt>
      <dd>{build.detectedGameType === null ? 'None' : GAME_TYPE_LABELS[build.detectedGameType]}</dd>
    </dl>
  );
}

type GameFormProps = {
  game: AdminGame;
  canEdit: boolean;
  /** The game's version the tab loaded or last saved: every game edit of the tab sends it. */
  updatedAt: string;
  onSaved: (updatedAt: string) => void;
};

/**
 * How the game is added, the devices it runs on and, for an uploaded game, its engine. Choosing an engine
 * also sets it on the active version, so the preview and a later rollback keep it.
 */
function GameSetupForm({ game, canEdit, updatedAt, onSaved }: GameFormProps): JSX.Element {
  const form = useAppForm(GameSetupFormSchema, setupValuesOf(game));
  const update = useUpdateGame();
  const fetchLatest = useFetchLatestGame();
  const readOnly = !canEdit;
  const isMethodLocked = METHOD_LOCKED.includes(game.status);
  const detected = game.activeBuild?.detectedGameType ?? null;

  return (
    <AppForm
      form={form}
      label="Game setup"
      saveLabel="Save"
      savedMessage={savedMessageFor('Game setup saved', game.status === 'PUBLISHED')}
      fieldLabels={SETUP_LABELS}
      valueText={(name, value) =>
        name === 'gameType' && value === null ? 'The engine found in the version' : undefined
      }
      readOnly={readOnly}
      onSave={async (values) => {
        const saved = await update.mutateAsync({
          gameId: game.id,
          body: setupBody(values, game, updatedAt),
        });
        onSaved(saved.updatedAt);
        return setupValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest(game.id);
        onSaved(latest.updatedAt);
        form.reset(setupValuesOf(latest));
      }}
    >
      <FormSection title="How the game is added">
        <RadioField<SetupValues>
          name="integrationMethod"
          label="How the game is added"
          options={INTEGRATION_METHOD_OPTIONS}
          readOnly={readOnly || isMethodLocked}
          hint={
            isMethodLocked
              ? 'A published or scheduled game keeps how it is added. Hide it or cancel the schedule first.'
              : undefined
          }
        />
        <MultiSelectField<SetupValues>
          name="supportedDevices"
          label="Supported devices"
          options={DEVICE_OPTIONS}
          readOnly={readOnly}
          hint="The game page says which devices the game is made for. Choose at least one before publishing."
        />
      </FormSection>
      {game.integrationMethod === 'EXTERNAL_URL' ? null : (
        <FormSection
          title="Game files"
          description="The version players get, and the engine that runs it."
        >
          <ActiveVersion game={game} />
          {hasEngineChoice(game) ? (
            <SelectField<SetupValues>
              name="gameType"
              label="Engine"
              options={ENGINE_OPTIONS}
              emptyLabel={
                detected === null
                  ? 'The engine found in the version'
                  : `The engine found in the version (${GAME_TYPE_LABELS[detected]})`
              }
              readOnly={readOnly}
              hint="Choose another only when the one found is wrong: the player loads the game as this engine."
            />
          ) : null}
        </FormSection>
      )}
    </AppForm>
  );
}

// ── The player ────────────────────────────────────────────────────────────────────────────────────────

const PLAYER_LABELS = {
  aspectRatio: 'Aspect ratio',
  orientation: 'Orientation',
  isFullscreenAllowed: 'Fullscreen allowed',
  isDesktopOnly: 'Needs a keyboard (desktop only)',
  loadingTimeoutSeconds: 'Loading time limit',
  minMemoryMb: 'Memory the game needs',
  iframePermissions: 'Browser features',
  sandboxFlags: 'Extra frame permissions',
  isCrossOriginIsolated: 'Cross-origin isolation',
  sdkCapabilities: 'SDK features',
  networkAllowlist: 'Servers the game may contact',
  imageSources: 'Image servers',
  mediaSources: 'Sound and video servers',
  fontSources: 'Font servers',
  runtimeParameters: 'Start parameters',
};

type PlayerSettingsFormProps = {
  gameId: string;
  config: RuntimeConfig;
  canEdit: boolean;
};

/**
 * How the player runs the game (`PUT …/runtime-config`, kyp/backend/game-pipeline.md section 13). It has
 * its own version: `null` until the first save, which is also what makes the orientation count as set.
 */
function PlayerSettingsForm({ gameId, config, canEdit }: PlayerSettingsFormProps): JSX.Element {
  const form = useAppForm(PlayerSettingsFormSchema, playerSettingsOf(config));
  const [updatedAt, setUpdatedAt] = useState(config.updatedAt);
  const save = useSaveRuntimeConfig();
  const fetchLatest = useFetchLatestRuntimeConfig();
  const readOnly = !canEdit;

  return (
    <AppForm
      form={form}
      label="Player settings"
      saveLabel="Save"
      savedMessage="Player settings saved"
      fieldLabels={PLAYER_LABELS}
      readOnly={readOnly}
      onSave={async (values: PlayerSettingsOutput) => {
        const saved = await save.mutateAsync({
          gameId,
          body: playerSettingsBody(values, updatedAt),
        });
        setUpdatedAt(saved.updatedAt);
        return playerSettingsOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest(gameId);
        setUpdatedAt(latest.updatedAt);
        form.reset(playerSettingsOf(latest));
      }}
    >
      <FormSection
        title="Screen"
        description={
          updatedAt === null
            ? 'These are the defaults. Save them once, changed or not, before publishing: that confirms the orientation.'
            : 'How the game fits the screen.'
        }
      >
        <TextField<PlayerSettingsValues>
          name="aspectRatio"
          label="Aspect ratio"
          required
          readOnly={readOnly}
          autoComplete="off"
          hint="Width:height of the game's frame, for example 16:9 or 9:16."
        />
        <SelectField<PlayerSettingsValues>
          name="orientation"
          label="Orientation"
          options={ORIENTATION_OPTIONS}
          readOnly={readOnly}
          hint="On a phone held the other way, players are asked to turn it."
        />
        <CheckboxField<PlayerSettingsValues>
          name="isFullscreenAllowed"
          label="Fullscreen allowed"
          readOnly={readOnly}
        />
        <CheckboxField<PlayerSettingsValues>
          name="isDesktopOnly"
          label="Needs a keyboard (desktop only)"
          readOnly={readOnly}
          hint="Phones and tablets show a message instead of the game."
        />
      </FormSection>
      <FormSection title="Loading" description="What the player waits for before it gives up.">
        <NumberField<PlayerSettingsValues>
          name="loadingTimeoutSeconds"
          label="Loading time limit (seconds)"
          required
          readOnly={readOnly}
          min={5}
          max={600}
          step={1}
          hint="From 5 to 600. After this the player says the game did not load and offers to try again."
        />
        <NumberField<PlayerSettingsValues>
          name="minMemoryMb"
          label="Memory the game needs (MB)"
          readOnly={readOnly}
          min={1}
          max={16_384}
          step={1}
          hint="Optional. Phones are warned that a game this large may not run well."
        />
      </FormSection>
      <FormSection
        title="Permissions"
        description="Everything here is off unless the game needs it. Turn on only what it uses."
      >
        <MultiSelectField<PlayerSettingsValues>
          name="iframePermissions"
          label="Browser features"
          options={PERMISSION_OPTIONS}
          readOnly={readOnly}
          hint="The browser still asks the player before a game uses the microphone or camera."
        />
        <MultiSelectField<PlayerSettingsValues>
          name="sandboxFlags"
          label="Extra frame permissions"
          options={SANDBOX_FLAG_OPTIONS}
          readOnly={readOnly}
        />
        <MultiSelectField<PlayerSettingsValues>
          name="sdkCapabilities"
          label="SDK features"
          options={SDK_CAPABILITY_OPTIONS}
          readOnly={readOnly}
          hint="What the game may ask the website for through the Zappyo SDK."
        />
        <CheckboxField<PlayerSettingsValues>
          name="isCrossOriginIsolated"
          label="Cross-origin isolation"
          readOnly={readOnly}
          hint="Only for games that need shared memory, such as some Unity and Godot builds. While it is on, the game's page on the website shows no ads and no other embeds around the game. A change reaches the game within a minute or two."
        />
      </FormSection>
      <FormSection
        title="Network"
        description="Servers outside our own that the game loads from or talks to. One host name per line, without https://."
      >
        <TextareaField<PlayerSettingsValues>
          name="networkAllowlist"
          label="Servers the game may contact"
          readOnly={readOnly}
          rows={3}
          hint="For example api.example.com. Up to 20."
        />
        <TextareaField<PlayerSettingsValues>
          name="imageSources"
          label="Image servers"
          readOnly={readOnly}
          rows={2}
        />
        <TextareaField<PlayerSettingsValues>
          name="mediaSources"
          label="Sound and video servers"
          readOnly={readOnly}
          rows={2}
        />
        <TextareaField<PlayerSettingsValues>
          name="fontSources"
          label="Font servers"
          readOnly={readOnly}
          rows={2}
        />
      </FormSection>
      <FormSection
        title="Start parameters"
        description="Added to the game's address when it starts. One name=value per line."
      >
        <TextareaField<PlayerSettingsValues>
          name="runtimeParameters"
          label="Start parameters"
          readOnly={readOnly}
          rows={3}
          hint="For example level=1. Up to 20."
        />
      </FormSection>
    </AppForm>
  );
}

/** The player settings once loaded; a failure to load offers Try again. */
function PlayerSettings({ gameId, canEdit }: { gameId: string; canEdit: boolean }): JSX.Element {
  const config = useRuntimeConfig(gameId);
  if (config.isPending) {
    return (
      <LoadingRegion label="Loading the player settings">
        <FormSkeleton fields={6} />
      </LoadingRegion>
    );
  }
  if (config.isError) {
    return (
      <LoadErrorState
        subject="the player settings"
        error={config.error}
        onRetry={() => void config.refetch()}
        titleLevel={2}
      />
    );
  }
  return <PlayerSettingsForm gameId={gameId} config={config.data} canEdit={canEdit} />;
}

// ── The tab ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * `/games/[gameId]/configuration` (P2-AD-14): how the game is added and its engine, an external game's
 * address, and the player settings. Each part saves on its own. The game setup and the address are both
 * edits of the game, so they share the version the tab loaded: saving one does not make the other stale.
 */
export function GameConfigurationTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  const [updatedAt, setUpdatedAt] = useState(game.updatedAt);
  return (
    <div className="flex flex-col gap-10">
      <GameSetupForm
        key={game.id}
        game={game}
        canEdit={canEdit}
        updatedAt={updatedAt}
        onSaved={setUpdatedAt}
      />
      {game.integrationMethod === 'EXTERNAL_URL' ? (
        <ExternalUrlCheck
          key={`${game.id}-address`}
          game={game}
          canEdit={canEdit}
          updatedAt={updatedAt}
          onSaved={setUpdatedAt}
        />
      ) : null}
      <PlayerSettings key={`${game.id}-player`} gameId={game.id} canEdit={canEdit} />
    </div>
  );
}
