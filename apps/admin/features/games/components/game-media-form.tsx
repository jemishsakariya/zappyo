'use client';

import {
  MAX_SCREENSHOTS_PER_GAME,
  MediaAssetSummarySchema,
  type AdminGame,
} from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { z } from 'zod';

import {
  AppForm,
  FormSection,
  MediaFormField,
  MediaListFormField,
  useAppForm,
} from '@/components/form';
import { savedMessageFor } from '@/lib/public-site';

import { useFetchLatestGame, useSaveGameMedia } from '../api/games.queries';
import {
  IMAGE_RULES,
  imageHint,
  mediaBody,
  mediaValuesOf,
  type GameMediaValues,
  type SingleImageRole,
} from '../lib/game-media';

import { useGameEditor } from './game-editor-shell';

const ChosenImageSchema = MediaAssetSummarySchema.nullable();

/** The Media tab's fields (kyp/adminpanel/screens.md, game editor): one file per role, and the screenshots. */
export const GameMediaFormSchema = z.object({
  ICON: ChosenImageSchema,
  THUMBNAIL: ChosenImageSchema,
  FEATURED: ChosenImageSchema,
  BANNER: ChosenImageSchema,
  PREVIEW_VIDEO: ChosenImageSchema,
  screenshots: z
    .array(MediaAssetSummarySchema)
    .max(MAX_SCREENSHOTS_PER_GAME, `Use at most ${String(MAX_SCREENSHOTS_PER_GAME)} screenshots.`),
});

/** The names the stale-update dialog lists the admin's changes by. */
const FIELD_LABELS: Record<keyof GameMediaValues, string> = {
  ICON: IMAGE_RULES.ICON.label,
  THUMBNAIL: IMAGE_RULES.THUMBNAIL.label,
  FEATURED: IMAGE_RULES.FEATURED.label,
  BANNER: IMAGE_RULES.BANNER.label,
  PREVIEW_VIDEO: IMAGE_RULES.PREVIEW_VIDEO.label,
  screenshots: IMAGE_RULES.SCREENSHOT.label,
};

/** The screenshots for the stale-update dialog: "3 screenshots". */
export function screenshotsText(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  if (value.length === 0) {
    return '(empty)';
  }
  return value.length === 1 ? '1 screenshot' : `${String(value.length)} screenshots`;
}

type GameMediaFormProps = {
  game: AdminGame;
  /** False without `games.edit` or for a game in the bin: the images show read only, with no Save. */
  canEdit: boolean;
};

/**
 * The game editor's Media tab (P2-AD-13): the icon, thumbnail, featured image, banner and preview, and the
 * screenshots in order. Each image says the size the website needs; Save sends every image at once, from
 * the version of the game the form loaded.
 */
export function GameMediaForm({ game, canEdit }: GameMediaFormProps): JSX.Element {
  const form = useAppForm(GameMediaFormSchema, mediaValuesOf(game));
  // The version this form started from: a newer one saved by someone else makes the save stale.
  const [updatedAt, setUpdatedAt] = useState(game.updatedAt);
  const save = useSaveGameMedia();
  const fetchLatest = useFetchLatestGame();
  const readOnly = !canEdit;

  function imageField(role: SingleImageRole): JSX.Element {
    const rule = IMAGE_RULES[role];
    return (
      <MediaFormField<GameMediaValues>
        name={role}
        label={rule.label}
        hint={imageHint(rule)}
        kind={rule.kind}
        minSize={rule.minSize}
        readOnly={readOnly}
      />
    );
  }

  return (
    <AppForm
      form={form}
      label="Media"
      onSave={async (values) => {
        const saved = await save.mutateAsync({
          gameId: game.id,
          // `game` follows the cache, which each save and reload updates: its images outside this tab
          // (the social image) go back as they are now.
          body: mediaBody(values, game, updatedAt),
        });
        setUpdatedAt(saved.updatedAt);
        return mediaValuesOf(saved);
      }}
      saveLabel="Save"
      savedMessage={savedMessageFor('Images saved', game.status === 'PUBLISHED')}
      fieldLabels={FIELD_LABELS}
      valueText={(name, value) => (name === 'screenshots' ? screenshotsText(value) : undefined)}
      readOnly={readOnly}
      onReloadLatest={async () => {
        const latest = await fetchLatest(game.id);
        setUpdatedAt(latest.updatedAt);
        form.reset(mediaValuesOf(latest));
      }}
    >
      <FormSection
        title="Icon and thumbnail"
        description="A game needs both before it can be published."
      >
        {imageField('ICON')}
        {imageField('THUMBNAIL')}
      </FormSection>
      <FormSection title="Large images">
        {imageField('FEATURED')}
        {imageField('BANNER')}
      </FormSection>
      <FormSection title="Screenshots and preview">
        <MediaListFormField<GameMediaValues>
          name="screenshots"
          label={IMAGE_RULES.SCREENSHOT.label}
          itemLabel="Screenshot"
          hint={imageHint(IMAGE_RULES.SCREENSHOT)}
          max={MAX_SCREENSHOTS_PER_GAME}
          kind={IMAGE_RULES.SCREENSHOT.kind}
          minSize={IMAGE_RULES.SCREENSHOT.minSize}
          readOnly={readOnly}
        />
        {imageField('PREVIEW_VIDEO')}
      </FormSection>
    </AppForm>
  );
}

/** `/games/[gameId]/media`: the images of the game the editor shell loaded. */
export function GameMediaTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  return <GameMediaForm key={game.id} game={game} canEdit={canEdit} />;
}
