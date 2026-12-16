'use client';

import type { GameReportReason } from '@zappyo/validation';
import type { JSX } from 'react';

import { Dialog, DialogContent, type DialogContentProps } from '@zappyo/ui';

import type { ReportedGame } from '../lib/report-details';
import { ReportGameForm } from './report-game-form';

export type ReportGameDialogProps = {
  game: ReportedGame;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The reason chosen when it opens; `null` for none. */
  initialReason: GameReportReason | null;
  botCheckSiteKey: string;
  /** Called once the report is stored; the caller closes the dialog and confirms with a toast. */
  onSent: () => void;
  /** Where focus goes when it closes (the dialog has no trigger of its own: it opens from two places). */
  onCloseAutoFocus?: DialogContentProps['onCloseAutoFocus'];
};

/**
 * "Report a problem" (P6-FE-08; prototype-reference.md section 4): a dialog with the report reasons,
 * optional details and email. It traps focus and closes on Esc (`@zappyo/ui` `Dialog`). Its form, and
 * with it the bot check, exists only while it is open.
 */
export function ReportGameDialog({
  game,
  isOpen,
  onOpenChange,
  initialReason,
  botCheckSiteKey,
  onSent,
  onCloseAutoFocus,
}: ReportGameDialogProps): JSX.Element {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        title="Report a problem"
        description={`Tell us what is wrong with ${game.title}.`}
        {...(onCloseAutoFocus === undefined ? {} : { onCloseAutoFocus })}
      >
        <ReportGameForm
          game={game}
          initialReason={initialReason}
          botCheckSiteKey={botCheckSiteKey}
          onSent={onSent}
        />
      </DialogContent>
    </Dialog>
  );
}
