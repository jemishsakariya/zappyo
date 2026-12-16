'use client';

import type { AdminNavigationMenu, NavigationLocation } from '@zappyo/validation';
import type { JSX, RefObject } from 'react';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  NumberField,
  SwitchField,
  TextField,
  conflictAsFieldError,
  useAppForm,
} from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { ApiError, isApiError } from '@/services/api-error';

import { useCreateMenu, useUpdateMenu } from '../api/navigation.queries';
import {
  MenuFormSchema,
  menuKeyOf,
  menuValuesOf,
  type MenuFormOutput,
  type MenuFormValues,
} from '../lib/menu-form';
import { menuWordOf } from '../lib/menu-items';

type MenuDialogProps = {
  /** The menu to change, or `null` for a new one in `location`. */
  menu: AdminNavigationMenu | null;
  location: NavigationLocation;
  onClose: () => void;
  onReloadLatest: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Adds a menu (a footer section) or renames one, shows or hides it, or moves it among the others. */
export function MenuDialog({
  menu,
  location,
  onClose,
  onReloadLatest,
  returnFocusTo,
  fallbackFocusTo,
}: MenuDialogProps): JSX.Element {
  const form = useAppForm(MenuFormSchema, menuValuesOf(menu));
  const create = useCreateMenu();
  const update = useUpdateMenu();
  const word = menuWordOf(location);
  const isNew = menu === null;

  async function save(values: MenuFormOutput): Promise<undefined> {
    if (menu === null) {
      await create
        .mutateAsync({
          key: menuKeyOf(location, values.title),
          location,
          title: values.title,
          isVisible: values.isVisible,
        })
        .catch((error: unknown) => {
          // The key is made from the title: a key in use means a title in use here.
          throw conflictAsFieldError(
            isApiError(error, 'ALREADY_EXISTS')
              ? new ApiError({
                  status: error.status,
                  code: 'ALREADY_EXISTS',
                  message: `Another ${word} here already has this title. Choose another title.`,
                  requestId: error.requestId,
                })
              : error,
            'title',
          );
        });
    } else {
      await update.mutateAsync({
        menuId: menu.id,
        body: {
          title: values.title,
          isVisible: values.isVisible,
          sortOrder: values.sortOrder,
          updatedAt: menu.updatedAt,
        },
      });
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
        title={isNew ? `New ${word}` : `Edit "${menu.title}"`}
        description={
          location === 'FOOTER'
            ? 'The website shows the title above the section’s links.'
            : 'The website shows the links of the menus here one after another.'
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
          label={isNew ? `New ${word}` : 'Menu'}
          onSave={save}
          saveLabel={isNew ? `Add ${word}` : 'Save'}
          savedMessage={`${isNew ? `${word.charAt(0).toUpperCase()}${word.slice(1)} added` : 'Saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={{ title: 'Title', isVisible: 'Shown on the website', sortOrder: 'Order' }}
          onCancel={onClose}
          onReloadLatest={onReloadLatest}
        >
          <TextField<MenuFormValues> name="title" label="Title" required autoComplete="off" />
          <SwitchField<MenuFormValues>
            name="isVisible"
            label="Shown on the website"
            hint={`A hidden ${word} keeps its links.`}
          />
          {isNew ? null : (
            <NumberField<MenuFormValues>
              name="sortOrder"
              label="Order"
              required
              min={0}
              max={10_000}
              step={1}
              hint="Smallest number first."
            />
          )}
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
