'use client';

import type { JSX, RefObject } from 'react';

import { Button, Dialog, DialogClose, DialogContent } from '@zappyo/ui';

import { outcomeText, type BulkOutcome } from '../lib/bulk-actions';

type BulkResultsDialogProps = {
  outcome: BulkOutcome;
  onClose: () => void;
  /** Gets focus when the dialog closes: the bulk bar it came from is gone by then. */
  focusAfter: RefObject<HTMLElement | null>;
};

/**
 * What a bulk action did when some games were refused: how many were done, and each refused game with
 * the reason its one-game route gives (for a game not ready to publish, what it is missing).
 */
export function BulkResultsDialog({
  outcome,
  onClose,
  focusAfter,
}: BulkResultsDialogProps): JSX.Element {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={outcomeText(outcome)}
        description={`These games were not ${outcome.spec.done}:`}
        className="max-w-140"
        onCloseAutoFocus={(event) => {
          if (focusAfter.current !== null) {
            event.preventDefault();
            focusAfter.current.focus();
          }
        }}
      >
        <ul aria-label="Games not changed" className="flex flex-col gap-3">
          {outcome.failures.map((failure) => (
            <li key={failure.gameId} className="flex flex-col gap-0.5">
              <span className="font-semibold">{failure.title}</span>
              <span className="text-body-sm text-mute">{failure.reason}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <DialogClose asChild>
            <Button variant="soft">Done</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
