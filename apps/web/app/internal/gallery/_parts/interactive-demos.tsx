'use client';

import type { JSX } from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  ErrorState,
  Field,
  Input,
  ToastProvider,
  useToast,
} from '@zappyo/ui';

/** The gallery pieces that need the browser: a dialog, a toast and an error state with a retry. */
export function InteractiveDemos(): JSX.Element {
  return (
    <ToastProvider>
      <div className="flex flex-wrap gap-3">
        <DialogDemo />
        <ToastDemo />
      </div>
      <ErrorState
        className="mt-6"
        title="We could not load these games"
        description="Check your connection and try again."
        onRetry={() => undefined}
      />
    </ToastProvider>
  );
}

function DialogDemo(): JSX.Element {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="soft">Open dialog</Button>
      </DialogTrigger>
      <DialogContent title="Report a problem" description="Tell us what went wrong with this game.">
        <Field htmlFor="gallery-dialog-details" label="Details">
          <Input id="gallery-dialog-details" placeholder="The game stops loading at 80%" />
        </Field>
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="soft">Cancel</Button>
          </DialogClose>
          <Button variant="accent">Send report</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ToastDemo(): JSX.Element {
  const { showToast } = useToast();
  return (
    <Button variant="soft" onClick={() => showToast('Link copied')}>
      Show toast
    </Button>
  );
}
