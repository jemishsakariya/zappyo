'use client';

import type { AdminRedirect } from '@zappyo/validation';
import { useState, type JSX, type RefObject } from 'react';

import { Dialog, DialogContent } from '@zappyo/ui';

import { AppForm, RadioField, TextField, useAppForm } from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useCreateRedirect, useUpdateRedirect } from '../api/redirects.queries';
import {
  chainNoticeOf,
  EMPTY_REDIRECT,
  redirectBodyOf,
  redirectFieldError,
  RedirectFormSchema,
  redirectValuesOf,
  STATUS_CODE_OPTIONS,
  type RedirectOutput,
  type RedirectValues,
} from '../lib/redirect-form';

const FIELD_LABELS = {
  fromPath: 'Old path',
  toPath: 'New path',
  statusCode: 'Kind of redirect',
};

type RedirectDialogProps = {
  /** The redirect to change, or `null` for a new one. */
  redirect: AdminRedirect | null;
  onClose: () => void;
  /** After a save whose target redirected on: the message that says where it goes instead. */
  onChained: (message: string) => void;
  /** After someone else changed the redirect: the table loads again, and the dialog opens afresh. */
  onStale: () => Promise<void>;
  /** The button that opened the dialog, which gets focus back. */
  returnFocusTo: RefObject<HTMLElement | null>;
  /** Gets focus when that button is gone (the redirect moved to another page of the table). */
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Adds a redirect or changes one, in a dialog over the redirects table (kyp/adminpanel/screens.md,
 * `/seo/redirects`). A loop, an old path the public still sees and an old path another redirect starts at
 * show on their fields.
 */
export function RedirectDialog({
  redirect,
  onClose,
  onChained,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: RedirectDialogProps): JSX.Element {
  const form = useAppForm(
    RedirectFormSchema,
    redirect === null ? EMPTY_REDIRECT : redirectValuesOf(redirect),
  );
  // The version the dialog started from: a newer one saved by someone else makes the save stale.
  const [opened] = useState(redirect);
  const create = useCreateRedirect();
  const update = useUpdateRedirect();

  async function save(values: RedirectOutput): Promise<undefined> {
    const body = redirectBodyOf(values);
    const saving =
      opened === null
        ? create.mutateAsync(body)
        : update.mutateAsync({
            redirectId: opened.id,
            body: { ...body, updatedAt: opened.updatedAt },
          });
    const saved = await saving.catch((error: unknown) => {
      throw redirectFieldError(error);
    });
    const chained = chainNoticeOf(values.toPath, saved);
    if (chained !== null) {
      onChained(chained);
    }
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
        title={redirect === null ? 'New redirect' : 'Edit redirect'}
        description="Visitors and search engines that ask for the old path are sent to the new one."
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
        {redirect?.source === 'automatic' ? (
          <p className="text-body-sm text-mute">
            Made automatically when a page’s address changed. Saving makes it a manual redirect.
          </p>
        ) : null}
        <AppForm
          form={form}
          label={redirect === null ? 'New redirect' : 'Redirect'}
          onSave={save}
          saveLabel={redirect === null ? 'Add redirect' : 'Save'}
          savedMessage={`${redirect === null ? 'Redirect added' : 'Redirect saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          onCancel={onClose}
          onReloadLatest={onStale}
        >
          <TextField<RedirectValues>
            name="fromPath"
            label="Old path"
            required
            autoComplete="off"
            placeholder="/games/old-name"
            hint="A path on this site that starts with /, without the domain. No page may be live there."
          />
          <TextField<RedirectValues>
            name="toPath"
            label="New path"
            required
            autoComplete="off"
            placeholder="/games/new-name"
            hint="Where visitors go instead: a path on this site that starts with /."
          />
          <RadioField<RedirectValues>
            name="statusCode"
            label="Kind of redirect"
            options={STATUS_CODE_OPTIONS}
          />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
