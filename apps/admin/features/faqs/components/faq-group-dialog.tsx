'use client';

import type { AdminFaqGroup, FaqScope } from '@zappyo/validation';
import { Gamepad2 } from 'lucide-react';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { useController, useFormContext, useWatch } from 'react-hook-form';

import { Button, Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  NumberField,
  RadioField,
  SelectField,
  SwitchField,
  TextField,
  useAppForm,
  type RadioOption,
} from '@/components/form';
import { FieldMessage, messageIdOf } from '@/components/form/field-message';
import { useField } from '@/components/form/use-field';
import { categoryPathOptions } from '@/components/pickers/catalogue';
import { useCategoryTreeChoices } from '@/components/pickers/catalogue.queries';
import { GamePickerDialog } from '@/components/pickers/game-picker';
import { useCan } from '@/hooks/use-can';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useCreateFaqGroup, useUpdateFaqGroup } from '../api/faqs.queries';
import { groupPlace, scopeHint, scopeLabel } from '../lib/faq-scopes';
import {
  GroupFormSchema,
  groupChanges,
  type FaqOwner,
  groupValuesOf,
  newGroupBody,
  type GroupFormOutput,
  type GroupFormValues,
} from '../lib/group-form';

const FIELD_LABELS = {
  scope: 'Shown on',
  game: 'Game',
  categoryId: 'Category',
  title: 'Title',
  isVisible: 'Shown on the website',
  sortOrder: 'Order',
};

/** Scopes everyone may choose; a game or category is chosen from lists read with `games.view`. */
const OPEN_SCOPES: readonly FaqScope[] = ['GLOBAL', 'DEVELOPER'];
const OWNED_SCOPES: readonly FaqScope[] = ['GAME', 'CATEGORY'];

function scopeOption(scope: FaqScope): RadioOption {
  return { value: scope, label: scopeLabel(scope), hint: scopeHint(scope) };
}

/** The game of a game group: its title and a button that opens the game picker. */
function GroupGameField(): JSX.Element {
  const { control } = useFormContext<GroupFormValues>();
  const { field } = useController({ control, name: 'game' });
  const { id, error } = useField<GroupFormValues>('game', undefined);
  const [picking, setPicking] = useState(false);
  const chooseButton = useRef<HTMLElement | null>(null);
  const game = field.value;

  return (
    <fieldset
      id={id}
      tabIndex={-1}
      className="flex flex-col gap-2 outline-none"
      aria-describedby={messageIdOf(id, undefined, error)}
      aria-invalid={error === undefined ? undefined : true}
    >
      <legend className="mb-1.5 text-body-sm font-semibold text-ink">Game (required)</legend>
      <p className="text-body-sm text-ink">{game === null ? 'No game chosen yet.' : game.title}</p>
      <div>
        <Button
          type="button"
          variant="soft"
          onClick={(event) => {
            chooseButton.current = event.currentTarget;
            setPicking(true);
          }}
        >
          <Gamepad2 aria-hidden="true" />
          {game === null ? 'Choose a game…' : 'Choose another game…'}
        </Button>
      </div>
      <FieldMessage id={id} error={error} hint={undefined} />
      <GamePickerDialog
        open={picking}
        onOpenChange={setPicking}
        title="Choose the game"
        selected={[]}
        limit={1}
        pickLabel="Use this game"
        returnFocusTo={chooseButton}
        onPick={(games) => {
          const picked = games[0];
          if (picked !== undefined) {
            field.onChange({ id: picked.id, title: picked.title });
            field.onBlur();
          }
        }}
      />
    </fieldset>
  );
}

/** The category of a category group, by its path ("Action / Shooter"). */
function GroupCategoryField(): JSX.Element {
  const tree = useCategoryTreeChoices();
  return (
    <SelectField<GroupFormValues>
      name="categoryId"
      label="Category"
      required
      emptyLabel={tree.isPending ? 'Loading the categories…' : 'Choose a category'}
      options={categoryPathOptions(tree.data ?? [])}
    />
  );
}

/** Where a new group shows, and the game or category it belongs to. */
function NewGroupPlaceFields({ mayPickOwner }: { mayPickOwner: boolean }): JSX.Element {
  const { control } = useFormContext<GroupFormValues>();
  const scope = useWatch({ control, name: 'scope' });
  const scopes = mayPickOwner ? [...OPEN_SCOPES, ...OWNED_SCOPES] : OPEN_SCOPES;
  return (
    <>
      <RadioField<GroupFormValues>
        name="scope"
        label="Shown on"
        required
        options={scopes.map(scopeOption)}
      />
      {scope === 'GAME' ? <GroupGameField /> : null}
      {scope === 'CATEGORY' ? <GroupCategoryField /> : null}
    </>
  );
}

type FaqGroupDialogProps = {
  /** The group to change, or `null` for a new one. */
  group: AdminFaqGroup | null;
  /** The game or category a new group belongs to, in its editor; on `/faqs` the admin chooses. */
  owner?: FaqOwner | undefined;
  onClose: () => void;
  /** After someone else changed the group: the list loads again, and the dialog opens afresh. */
  onReloadLatest: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Adds an FAQ group or changes one (P4-AD-14). A new group chooses where it shows; a game or category group
 * picks its game or category by name (plan change P4-PL-01). A saved group changes its title, whether it is
 * shown and its order among the groups of the same place.
 */
export function FaqGroupDialog({
  group,
  owner,
  onClose,
  onReloadLatest,
  returnFocusTo,
  fallbackFocusTo,
}: FaqGroupDialogProps): JSX.Element {
  const form = useAppForm(GroupFormSchema, groupValuesOf(group, owner));
  const mayPickOwner = useCan('games.view');
  const create = useCreateFaqGroup();
  const update = useUpdateFaqGroup();
  const isNew = group === null;

  async function save(values: GroupFormOutput): Promise<undefined> {
    if (group === null) {
      await create.mutateAsync(newGroupBody(values));
    } else {
      const body = groupChanges(group, values);
      if (body !== null) {
        await update.mutateAsync({ groupId: group.id, body });
      }
    }
    onClose();
    return undefined;
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE))) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={isNew ? 'New FAQ group' : `Edit "${group.title}"`}
        description="A group is a titled list of questions shown together on the website."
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
          label={isNew ? 'New FAQ group' : 'FAQ group'}
          onSave={save}
          saveLabel={isNew ? 'Add group' : 'Save'}
          savedMessage={`${isNew ? 'Group added' : 'Saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          onCancel={onClose}
          onReloadLatest={onReloadLatest}
        >
          {isNew && owner === undefined ? (
            <NewGroupPlaceFields mayPickOwner={mayPickOwner} />
          ) : null}
          {isNew && owner !== undefined ? (
            <p className="text-body-sm text-mute">
              Shown on: {groupPlace({ scope: owner.scope, ownerName: owner.name })}.
            </p>
          ) : null}
          {isNew ? null : (
            <p className="text-body-sm text-mute">
              Shown on: {groupPlace(group)}. The place of a saved group does not change.
            </p>
          )}
          <TextField<GroupFormValues> name="title" label="Title" required autoComplete="off" />
          <SwitchField<GroupFormValues>
            name="isVisible"
            label="Shown on the website"
            hint="A hidden group keeps its questions."
          />
          {isNew ? null : (
            <NumberField<GroupFormValues>
              name="sortOrder"
              label="Order"
              required
              min={0}
              max={10_000}
              step={1}
              hint="Groups of the same place show smallest number first."
            />
          )}
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
