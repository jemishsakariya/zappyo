'use client';

import { AdminCurrentSessionSchema } from '@zappyo/validation';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { Button, Dialog, DialogContent } from '@zappyo/ui';

import { apiClient } from '@/services/api-client';

import { SignOutButton } from './sign-out-button';

/** The warning opens this long before the server would end an idle session. */
export const IDLE_WARNING_LEAD_MS = 2 * 60_000;
/** The session is checked this long after it should have ended, to be sure the server agrees. */
const END_CHECK_MARGIN_MS = 5_000;

type IdleWarningDialogProps = {
  /** From the session: a full session ends after this long without a request. */
  idleTimeoutSeconds: number;
  /** While the Sign in again dialog is open there is nothing to warn about. */
  paused: boolean;
};

/**
 * "You will be signed out in 2 minutes. Stay signed in?" (kyp/adminpanel/roles-and-permissions.md
 * section 7). The count starts again after every answer from the API, as the server's idle timer does.
 * **Stay signed in** makes one call, which keeps the session alive. If nobody answers, the session is
 * checked when it should have ended: the API's `401` then opens the Sign in again dialog.
 */
export function IdleWarningDialog({
  idleTimeoutSeconds,
  paused,
}: IdleWarningDialogProps): JSX.Element {
  const [lastActivity, setLastActivity] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(
    () =>
      apiClient.onActivity(() => {
        setLastActivity(Date.now());
        setOpen(false);
      }),
    [],
  );

  const checkSession = useCallback(async (): Promise<void> => {
    setChecking(true);
    try {
      // Any answer counts as activity; a 401 opens the Sign in again dialog through the API client.
      await apiClient.get('/auth/session', AdminCurrentSessionSchema);
    } catch {
      // Nothing more to do here: see above.
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (paused) {
      return undefined;
    }
    const idleMs = idleTimeoutSeconds * 1000;
    const now = Date.now();
    const warn = setTimeout(
      () => {
        setOpen(true);
      },
      Math.max(0, lastActivity + idleMs - IDLE_WARNING_LEAD_MS - now),
    );
    const end = setTimeout(
      () => {
        void checkSession();
      },
      Math.max(0, lastActivity + idleMs + END_CHECK_MARGIN_MS - now),
    );
    return () => {
      clearTimeout(warn);
      clearTimeout(end);
    };
  }, [lastActivity, idleTimeoutSeconds, paused, checkSession]);

  return (
    <Dialog
      open={open && !paused}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          setOpen(false);
        }
      }}
    >
      <DialogContent
        title="Are you still there?"
        description="You will be signed out in 2 minutes. Stay signed in?"
      >
        <div className="flex flex-wrap justify-end gap-2">
          <SignOutButton />
          <Button variant="accent" disabled={checking} onClick={() => void checkSession()}>
            Stay signed in
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
