'use client';

import { useState, type JSX } from 'react';

import { Button, Dialog, DialogContent } from '@zappyo/ui';

import type { ChangedField } from '@/components/form/form-helpers';

import { toast } from './toast-store';

type StaleUpdateDialogProps = {
  open: boolean;
  /** The admin's own changes, which reloading throws away. */
  changes: readonly ChangedField[];
  /** Copies the changes (as text) to the clipboard. */
  onCopy: () => Promise<void>;
  /** Loads the version someone else saved; the admin's changes are lost. */
  onReload: () => void | Promise<void>;
};

/**
 * Someone else saved first (`409 STALE_UPDATE`, decision AD-0004). Nothing is overwritten: the admin
 * reloads the latest version, after copying their own changes if they want to apply them again. There is
 * no "overwrite anyway" and no way to dismiss the dialog without choosing.
 */
export function StaleUpdateDialog({
  open,
  changes,
  onCopy,
  onReload,
}: StaleUpdateDialogProps): JSX.Element {
  const [busy, setBusy] = useState(false);

  async function reload(): Promise<void> {
    setBusy(true);
    try {
      await onReload();
    } finally {
      setBusy(false);
    }
  }

  async function copyThenReload(): Promise<void> {
    try {
      await onCopy();
      toast.success('Your changes are copied.');
    } catch {
      toast.error(null, 'Could not copy. Note your changes from the list before reloading.');
      return;
    }
    await reload();
  }

  return (
    <Dialog open={open}>
      <DialogContent
        title="Someone else saved this while you were editing"
        description="Your changes were not saved, so nothing of theirs is lost. Load the latest version, then make your changes again."
        role="alertdialog"
        showClose={false}
        className="max-w-120"
        onEscapeKeyDown={(event) => {
          event.preventDefault();
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        <div className="flex flex-col gap-4">
          {changes.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <h3 className="text-body-sm font-semibold">Your changes</h3>
              <dl className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-md bg-surf2 p-3 text-body-sm">
                {changes.map((change) => (
                  <div key={change.label} className="flex flex-wrap gap-x-2">
                    <dt className="font-semibold">{change.label}:</dt>
                    <dd className="break-all text-mute">{change.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {changes.length === 0 ? null : (
              <Button variant="soft" disabled={busy} onClick={() => void copyThenReload()}>
                Copy my changes and reload
              </Button>
            )}
            <Button variant="accent" disabled={busy} onClick={() => void reload()}>
              {busy ? 'Loading…' : 'Load the latest version'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
