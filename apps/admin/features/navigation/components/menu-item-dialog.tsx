'use client';

import {
  NAVIGATION_LINK_TYPES,
  type AdminNavigationItem,
  type NavigationLinkTarget,
  type NavigationLocation,
} from '@zappyo/validation';
import { TriangleAlert } from 'lucide-react';
import { useEffect, type JSX, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  CheckboxField,
  RadioField,
  SelectField,
  SwitchField,
  TextField,
  useAppForm,
} from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useLinkTargets } from '../api/navigation.queries';
import {
  ICON_OPTIONS,
  ItemFormSchema,
  LINK_KIND_LABELS,
  SITE_PAGES,
  isOwnedTarget,
  itemValuesOf,
  targetOptions,
  type ItemFormOutput,
  type ItemFormValues,
} from '../lib/menu-items';

const FIELD_LABELS = {
  label: 'Label',
  linkType: 'Links to',
  target: 'Target',
  icon: 'Icon',
  opensNewTab: 'Opens in a new tab',
  isVisible: 'Shown on the website',
};

/** A new kind of link starts with no target: the old one would not fit it. */
function useTargetFollowsKind(): void {
  const { watch, setValue } = useFormContext<ItemFormValues>();
  useEffect(() => {
    const subscription = watch((_values, { name }) => {
      if (name === 'linkType') {
        setValue('target', null, { shouldDirty: true });
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [watch, setValue]);
}

/** The list of the chosen kind, and a warning when the chosen one is not public. */
function OwnedTargetField({
  linkType,
}: {
  linkType: 'CATEGORY' | 'PAGE' | 'COLLECTION';
}): JSX.Element {
  const targets = useLinkTargets();
  const { control } = useFormContext<ItemFormValues>();
  const chosenId = useWatch({ control, name: 'target' });
  const lists: Record<typeof linkType, readonly NavigationLinkTarget[]> = {
    CATEGORY: targets.data?.categories ?? [],
    PAGE: targets.data?.pages ?? [],
    COLLECTION: targets.data?.collections ?? [],
  };
  const list = lists[linkType];
  const chosen = list.find((target) => target.id === chosenId);
  const kind = LINK_KIND_LABELS[linkType].replace(/^A /, '');
  return (
    <div className="flex flex-col gap-2">
      <SelectField<ItemFormValues>
        name="target"
        label={kind.charAt(0).toUpperCase() + kind.slice(1)}
        required
        emptyLabel={targets.isPending ? 'Loading…' : `Choose a ${kind}`}
        options={targetOptions(list)}
      />
      {chosen?.href === null ? (
        <p className="flex items-start gap-2 text-body-sm text-ink">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          This {kind} is not public: the website leaves the item out until it is.
        </p>
      ) : null}
    </div>
  );
}

/** The site page select; a path saved before that is not in the list stays a choice. */
function SitePageField({ savedPath }: { savedPath: string | null }): JSX.Element {
  const pages = SITE_PAGES.map((page) => ({
    value: page.path,
    label: `${page.label} (${page.path})`,
  }));
  const options =
    savedPath === null || pages.some((page) => page.value === savedPath)
      ? pages
      : [...pages, { value: savedPath, label: savedPath }];
  return (
    <SelectField<ItemFormValues>
      name="target"
      label="Page of the site"
      required
      emptyLabel="Choose a page"
      options={options}
    />
  );
}

function ItemFields({
  location,
  savedPath,
}: {
  location: NavigationLocation;
  savedPath: string | null;
}): JSX.Element {
  useTargetFollowsKind();
  const { control } = useFormContext<ItemFormValues>();
  const linkType = useWatch({ control, name: 'linkType' });
  return (
    <>
      <TextField<ItemFormValues> name="label" label="Label" required autoComplete="off" />
      <RadioField<ItemFormValues>
        name="linkType"
        label="Links to"
        required
        options={NAVIGATION_LINK_TYPES.map((type) => ({
          value: type,
          label: LINK_KIND_LABELS[type],
        }))}
      />
      {linkType === 'INTERNAL_PATH' ? <SitePageField savedPath={savedPath} /> : null}
      {linkType === 'EXTERNAL' ? (
        <TextField<ItemFormValues>
          name="target"
          label="Address"
          required
          autoComplete="off"
          hint="A full address that starts with https://."
        />
      ) : null}
      {linkType === 'CATEGORY' || linkType === 'PAGE' || linkType === 'COLLECTION' ? (
        <OwnedTargetField linkType={linkType} />
      ) : null}
      {location === 'SIDEBAR' ? (
        <SelectField<ItemFormValues>
          name="icon"
          label="Icon"
          emptyLabel="No icon"
          options={ICON_OPTIONS}
        />
      ) : null}
      <CheckboxField<ItemFormValues> name="opensNewTab" label="Opens in a new tab" />
      <SwitchField<ItemFormValues>
        name="isVisible"
        label="Shown on the website"
        hint="A hidden item keeps its place."
      />
    </>
  );
}

type MenuItemDialogProps = {
  /** The item to change, or `null` for a new one. */
  item: AdminNavigationItem | null;
  location: NavigationLocation;
  onSave: (values: ItemFormOutput) => Promise<void>;
  onClose: () => void;
  onReloadLatest: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Adds a menu item or changes one: its label, where it links, and how it shows. */
export function MenuItemDialog({
  item,
  location,
  onSave,
  onClose,
  onReloadLatest,
  returnFocusTo,
  fallbackFocusTo,
}: MenuItemDialogProps): JSX.Element {
  const form = useAppForm(ItemFormSchema, itemValuesOf(item, location));
  const isNew = item === null;
  const savedPath = item?.linkType === 'INTERNAL_PATH' ? item.target : null;

  async function save(values: ItemFormOutput): Promise<undefined> {
    await onSave(values);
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
        title={isNew ? 'New item' : `Edit "${item.label}"`}
        description={
          isOwnedTarget(item?.linkType ?? 'INTERNAL_PATH')
            ? 'A category, page or collection link follows its new address when it is renamed.'
            : 'The website shows the items in the order of the list.'
        }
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
          label={isNew ? 'New item' : 'Menu item'}
          onSave={save}
          saveLabel={isNew ? 'Add item' : 'Save'}
          savedMessage={`${isNew ? 'Item added' : 'Saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          onCancel={onClose}
          onReloadLatest={onReloadLatest}
        >
          <ItemFields location={location} savedPath={savedPath} />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
