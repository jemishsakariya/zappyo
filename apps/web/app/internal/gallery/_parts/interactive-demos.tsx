'use client';

import { useState, type JSX } from 'react';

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

import { getPublicSettings } from '@/services/settings.service';

/** The gallery pieces that need the browser: a dialog, a toast and an error state with a retry. */
export function InteractiveDemos(): JSX.Element {
  return (
    <ToastProvider>
      <div className="flex flex-wrap gap-3">
        <DialogDemo />
        <ToastDemo />
        <BrowserSettingsDemo />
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

/** Loads the public settings from the browser, through `/api`, with the same service the server uses. */
function BrowserSettingsDemo(): JSX.Element {
  const [siteName, setSiteName] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const loadSettings = (): void => {
    getPublicSettings()
      .then((settings) => {
        setSiteName(settings.siteName);
      })
      .catch(() => {
        setFailed(true);
      });
  };

  return (
    <div className="flex items-center gap-3">
      <Button variant="soft" onClick={loadSettings}>
        Load settings in the browser
      </Button>
      <output className="text-body-sm text-mute">
        {failed ? 'Could not load the settings.' : (siteName ?? '')}
      </output>
    </div>
  );
}
