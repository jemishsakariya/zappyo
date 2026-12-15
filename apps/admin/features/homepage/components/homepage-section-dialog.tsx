'use client';

import {
  HOMEPAGE_SECTION_MAX_GAMES,
  usesManualGames,
  type AdminHomepageSection,
  type HomepageSectionType,
  type HomepageSectionTypeInfo,
  type UpdateHomepageSectionBody,
} from '@zappyo/validation';
import { ListPlus, X } from 'lucide-react';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { useController, useFormContext, useWatch } from 'react-hook-form';

import { Button, Dialog, DialogContent, IconButton } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { AppForm, SelectField, SwitchField, TextField, useAppForm } from '@/components/form';
import { FieldMessage, messageIdOf } from '@/components/form/field-message';
import { readableValue } from '@/components/form/form-helpers';
import { useField } from '@/components/form/use-field';
import { GamePickerDialog, type PickedGame } from '@/components/pickers/game-picker';
import { SortableList } from '@/components/sortable';
import { StatusBadge } from '@/components/status-badge';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useCreateSection,
  useReplaceSectionGames,
  useUpdateSection,
} from '../api/homepage.queries';
import {
  SectionFormSchema,
  sectionTypeDescription,
  sectionTypeLabel,
  startingSettings,
  type SectionFormOutput,
  type SectionFormValues,
} from '../lib/section-types';

import { SectionSettingsFields } from './section-settings-fields';

const FIELD_LABELS = {
  title: 'Title',
  type: 'Section type',
  isVisible: 'Shown on the homepage',
  settings: 'Settings',
  games: 'Games',
};

/** The stale-update dialog's "your changes" list: games by title, settings by name. */
function valueText(name: string, value: unknown): string | undefined {
  if (name === 'games' && Array.isArray(value)) {
    return value
      .map((game: unknown) =>
        typeof game === 'object' && game !== null && 'title' in game ? String(game.title) : '',
      )
      .join(', ');
  }
  if (name === 'settings' && typeof value === 'object' && value !== null) {
    return Object.entries(value)
      .map(([setting, settingValue]) => `${setting}: ${readableValue(settingValue)}`)
      .join('; ');
  }
  return undefined;
}

/** The type a new section starts as: a custom list when the API offers it. */
function firstType(types: readonly HomepageSectionTypeInfo[]): HomepageSectionTypeInfo | undefined {
  return types.find((info) => info.type === 'MANUAL') ?? types[0];
}

function valuesOf(
  section: AdminHomepageSection | null,
  types: readonly HomepageSectionTypeInfo[],
): SectionFormValues {
  if (section !== null) {
    return {
      title: section.title,
      type: section.type,
      isVisible: section.isVisible,
      settings: section.settings,
      games: section.games,
    };
  }
  const info = firstType(types);
  return {
    title: '',
    type: info?.type ?? 'MANUAL',
    isVisible: true,
    settings: info === undefined ? {} : startingSettings(info),
    games: [],
  };
}

function sameGames(a: readonly PickedGame[], b: readonly PickedGame[]): boolean {
  return a.length === b.length && a.every((game, index) => game.id === b[index]?.id);
}

/** A new type starts from its own settings: the old type's would not fit it. */
function useSettingsFollowType(types: readonly HomepageSectionTypeInfo[]): void {
  const { watch, setValue } = useFormContext<SectionFormValues>();
  useEffect(() => {
    const subscription = watch((values, { name }) => {
      if (name !== 'type') {
        return;
      }
      const info = types.find((item) => item.type === values.type);
      if (info !== undefined) {
        setValue('settings', startingSettings(info), { shouldDirty: true });
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [types, watch, setValue]);
}

/** One chosen game: title, status, a warning when players cannot see it, and Remove. */
function ChosenGameRow({
  game,
  onRemove,
}: {
  game: PickedGame;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 truncate text-body font-medium">{game.title}</span>
      {game.isVisibleToPlayers ? null : (
        <span className="text-body-sm text-warning">Not visible to players</span>
      )}
      <StatusBadge kind="game" status={game.status} />
      <IconButton aria-label={`Remove ${game.title}`} className="size-8" onClick={onRemove}>
        <X />
      </IconButton>
    </div>
  );
}

/** The hand-picked games: chosen with the game picker, ordered by dragging, removed one by one. */
function SectionGamesField({ sectionTitle }: { sectionTitle: string }): JSX.Element {
  const { control } = useFormContext<SectionFormValues>();
  const { field } = useController({ control, name: 'games' });
  const hint = `The section shows them in this order, ${String(HOMEPAGE_SECTION_MAX_GAMES)} at most.`;
  const { id, error } = useField<SectionFormValues>('games', hint);
  const [picking, setPicking] = useState(false);
  // The Choose button, which gets focus back when the picker closes.
  const chooseButton = useRef<HTMLElement | null>(null);
  const games: PickedGame[] = field.value;

  function change(next: PickedGame[]): void {
    field.onChange(next);
    field.onBlur();
  }

  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={messageIdOf(id, hint, error)}>
      <legend className="text-body-sm font-semibold text-ink">Games (required)</legend>
      {games.length === 0 ? (
        <p className="text-body-sm text-mute">No games chosen yet.</p>
      ) : (
        <SortableList
          label="Games of this section"
          items={games}
          getId={(game) => game.id}
          getLabel={(game) => game.title}
          onReorder={(orderedIds) => {
            const byId = new Map(games.map((game) => [game.id, game]));
            change(orderedIds.flatMap((gameId) => byId.get(gameId) ?? []));
            return Promise.resolve();
          }}
          renderItem={(game) => (
            <ChosenGameRow
              game={game}
              onRemove={() => {
                change(games.filter((item) => item.id !== game.id));
              }}
            />
          )}
        />
      )}
      <div>
        <Button
          type="button"
          onClick={(event) => {
            chooseButton.current = event.currentTarget;
            setPicking(true);
          }}
        >
          <ListPlus aria-hidden="true" />
          Choose games…
        </Button>
      </div>
      <FieldMessage id={id} error={error} hint={hint} />
      <GamePickerDialog
        open={picking}
        onOpenChange={setPicking}
        title={sectionTitle === '' ? 'Choose the games' : `Choose the games of ${sectionTitle}`}
        selected={games}
        limit={HOMEPAGE_SECTION_MAX_GAMES}
        onPick={change}
        returnFocusTo={chooseButton}
      />
    </fieldset>
  );
}

/** The fields under the title: type, visibility, the type's settings, and the games when hand-picked. */
function SectionFields({ types }: { types: readonly HomepageSectionTypeInfo[] }): JSX.Element {
  useSettingsFollowType(types);
  const { control } = useFormContext<SectionFormValues>();
  const [type, settings, title] = useWatch({ control, name: ['type', 'settings', 'title'] });
  const info = types.find((item) => item.type === type);
  const chosenType: HomepageSectionType = type;
  return (
    <>
      <SelectField<SectionFormValues>
        name="type"
        label="Section type"
        required
        options={types.map((item) => ({ value: item.type, label: sectionTypeLabel(item.type) }))}
        hint={sectionTypeDescription(chosenType) || undefined}
      />
      <SwitchField<SectionFormValues>
        name="isVisible"
        label="Shown on the homepage"
        hint="A hidden section keeps its place and settings."
      />
      {info?.isPerVisitor === true ? (
        <p className="text-body-sm text-mute">
          The website fills this section for each visitor from their own games, so it shows nothing
          for a first visit.
        </p>
      ) : null}
      <SectionSettingsFields type={chosenType} />
      {usesManualGames(chosenType, settings) ? <SectionGamesField sectionTitle={title} /> : null}
    </>
  );
}

type HomepageSectionDialogProps = {
  /** The section to change, or `null` for a new one. */
  section: AdminHomepageSection | null;
  /** The types the API offers, with their starting settings. */
  types: readonly HomepageSectionTypeInfo[];
  onClose: () => void;
  /** After someone else changed the section: the list loads again, and the dialog opens afresh. */
  onStale: () => Promise<void>;
  /** The button that opened the dialog, which gets focus back. */
  returnFocusTo: RefObject<HTMLElement | null>;
  /** Gets focus when that button is gone. */
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Adds a homepage section or changes one (P3-AD-03; kyp/adminpanel/screens.md, homepage): title, type,
 * visibility, the type's own settings and, for a hand-picked section, its games. The fields follow the
 * chosen type. Saving sends the fields, then the games list, each with the `updatedAt` it read.
 */
export function HomepageSectionDialog({
  section,
  types,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: HomepageSectionDialogProps): JSX.Element {
  const form = useAppForm(SectionFormSchema, valuesOf(section, types));
  // The version the dialog started from: a newer one saved by someone else makes the save stale.
  const [opened] = useState(section);
  const create = useCreateSection();
  const update = useUpdateSection();
  const replaceGames = useReplaceSectionGames();

  async function saveNew(values: SectionFormOutput): Promise<void> {
    const created = await create.mutateAsync({
      title: values.title,
      type: values.type,
      settings: values.settings,
      isVisible: values.isVisible,
    });
    if (!usesManualGames(values.type, values.settings)) {
      return;
    }
    await replaceGames
      .mutateAsync({
        sectionId: created.id,
        body: { gameIds: values.games.map((game) => game.id), updatedAt: created.updatedAt },
      })
      .catch((error: unknown) => {
        // The section exists now: a second save would add it twice, so the dialog closes anyway.
        toast.error(
          error,
          `${values.title} was added, but its games could not be saved. Open it to choose them again.`,
        );
      });
  }

  async function saveChanges(
    current: AdminHomepageSection,
    values: SectionFormOutput,
  ): Promise<void> {
    const dirty = form.formState.dirtyFields;
    const changes: Omit<UpdateHomepageSectionBody, 'updatedAt'> = {};
    if (dirty.title === true) {
      changes.title = values.title;
    }
    if (dirty.type === true) {
      changes.type = values.type;
    }
    // A new type always takes its settings along.
    if (dirty.type === true || dirty.settings !== undefined) {
      changes.settings = values.settings;
    }
    if (dirty.isVisible === true) {
      changes.isVisible = values.isVisible;
    }
    let latest = current;
    if (Object.keys(changes).length > 0) {
      latest = await update.mutateAsync({
        sectionId: current.id,
        body: { ...changes, updatedAt: current.updatedAt },
      });
    }
    if (usesManualGames(values.type, values.settings) && !sameGames(values.games, current.games)) {
      await replaceGames.mutateAsync({
        sectionId: current.id,
        body: { gameIds: values.games.map((game) => game.id), updatedAt: latest.updatedAt },
      });
    }
  }

  async function save(values: SectionFormOutput): Promise<undefined> {
    await (opened === null ? saveNew(values) : saveChanges(opened, values));
    onClose();
    return undefined;
  }

  function closeUnlessKept(): void {
    if (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeUnlessKept();
        }
      }}
    >
      <DialogContent
        title={section === null ? 'New section' : `Edit "${section.title}"`}
        description="Sections show on the homepage in the order of the list."
        className="max-w-160"
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo.current;
          if (target !== null) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <AppForm
          form={form}
          label={section === null ? 'New section' : 'Section'}
          onSave={save}
          saveLabel={section === null ? 'Add section' : 'Save'}
          savedMessage={`${section === null ? 'Section added' : 'Saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          valueText={valueText}
          onCancel={onClose}
          onReloadLatest={onStale}
        >
          <TextField<SectionFormValues> name="title" label="Title" required autoComplete="off" />
          <SectionFields types={types} />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
