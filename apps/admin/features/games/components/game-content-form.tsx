'use client';

import type { AdminGame } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import { AppForm, FormSection, useAppForm } from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { OwnerFaqsSection } from '@/features/faqs';
import { savedMessageFor } from '@/lib/public-site';

import { useFetchLatestGame, useUpdateGame } from '../api/games.queries';
import {
  contentBody,
  contentValuesOf,
  controlsText,
  GameContentFormSchema,
  type GameContentOutput,
  type GameContentValues,
} from '../lib/game-content';
import { ControlsEditor } from './controls-editor';
import { useGameEditor } from './game-editor-shell';

/** The names the stale-update dialog lists the admin's changes by. */
const FIELD_LABELS = {
  howToPlayHtml: 'How to play',
  controls: 'Controls',
  featuresHtml: 'Features',
  tipsHtml: 'Tips and tricks',
  additionalContentHtml: 'More about the game',
};

type GameContentFormProps = {
  game: AdminGame;
  /** False without `games.edit` or for a game in the bin: the fields show read only, with no Save. */
  canEdit: boolean;
};

/**
 * The game editor's Content tab (P2-AD-15): the game page's sections in rich text and the controls list.
 * Every field of the tab is saved with the version the form loaded; an older one opens the stale dialog.
 */
export function GameContentForm({ game, canEdit }: GameContentFormProps): JSX.Element {
  const form = useAppForm(GameContentFormSchema, contentValuesOf(game));
  // The version this form started from: a newer one saved by someone else makes the save stale.
  const [updatedAt, setUpdatedAt] = useState(game.updatedAt);
  const update = useUpdateGame();
  const fetchLatest = useFetchLatestGame();
  const readOnly = !canEdit;

  async function save(values: GameContentOutput): Promise<GameContentValues> {
    const saved = await update.mutateAsync({
      gameId: game.id,
      body: contentBody(values, updatedAt),
    });
    setUpdatedAt(saved.updatedAt);
    return contentValuesOf(saved);
  }

  return (
    <AppForm
      form={form}
      label="Content"
      onSave={save}
      saveLabel="Save"
      savedMessage={savedMessageFor('Game saved', game.status === 'PUBLISHED')}
      fieldLabels={FIELD_LABELS}
      valueText={(name, value) => (name === 'controls' ? controlsText(value) : undefined)}
      readOnly={readOnly}
      onReloadLatest={async () => {
        const latest = await fetchLatest(game.id);
        setUpdatedAt(latest.updatedAt);
        form.reset(contentValuesOf(latest));
      }}
    >
      <FormSection
        title="Playing the game"
        description="Shown beside the game on its page. Players read it before they start."
      >
        <RichTextField<GameContentValues>
          name="howToPlayHtml"
          label="How to play"
          readOnly={readOnly}
        />
        <ControlsEditor<GameContentValues>
          name="controls"
          label="Controls"
          readOnly={readOnly}
          hint="A key or gesture and what it does, such as Space: Jump. Empty rows are not saved."
        />
      </FormSection>
      <FormSection title="About the game" description="Sections lower on the game page.">
        <RichTextField<GameContentValues>
          name="featuresHtml"
          label="Features"
          readOnly={readOnly}
        />
        <RichTextField<GameContentValues>
          name="tipsHtml"
          label="Tips and tricks"
          readOnly={readOnly}
        />
        <RichTextField<GameContentValues>
          name="additionalContentHtml"
          label="More about the game"
          readOnly={readOnly}
          tables
        />
      </FormSection>
    </AppForm>
  );
}

/**
 * `/games/[gameId]/content`: the form for the game the editor shell loaded, then the game's FAQs
 * (P4-AD-15), which save on their own with `faqs.manage` or `games.edit`.
 */
export function GameContentTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  return (
    <div className="flex flex-col gap-6">
      <GameContentForm key={game.id} game={game} canEdit={canEdit} />
      <OwnerFaqsSection
        key={`faqs-${game.id}`}
        owner={{ scope: 'GAME', id: game.id, name: game.title }}
        hostPermission="games.edit"
        readOnly={game.deletedAt !== null}
      />
    </div>
  );
}
