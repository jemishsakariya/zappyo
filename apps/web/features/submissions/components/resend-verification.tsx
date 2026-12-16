'use client';

import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { BotCheck, type BotCheckControl } from '@/features/bot-check';
import { BOT_CHECK_PENDING_MESSAGE } from '@/lib/form-messages';
import { resendSubmissionVerification } from '@/services/submissions.service';

import { resendErrorMessage } from '../lib/submission-messages';

/** Which verification email to send again: by an old link's token, or by the form's upload token. */
export type ResendTarget = { token: string } | { submissionId: string; uploadToken: string };

export type ResendVerificationProps = {
  target: ResendTarget;
  /** The bot check of the page (decision 0029): resending is protected too. */
  check: BotCheckControl;
  /** Said once the API took the request. */
  sentMessage: string;
};

type Outcome = { kind: 'idle' } | { kind: 'sent' } | { kind: 'failed'; message: string };

/**
 * "Send the email again" (P6-FE-05): the bot check and one button. The API answers the same whatever the
 * submission's state, so the confirmation says what happens next without claiming more.
 */
export function ResendVerification({
  target,
  check,
  sentMessage,
}: ResendVerificationProps): JSX.Element {
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [isSending, setIsSending] = useState(false);

  async function resend(): Promise<void> {
    if (check.token === null) {
      setOutcome({ kind: 'failed', message: BOT_CHECK_PENDING_MESSAGE });
      return;
    }
    setIsSending(true);
    try {
      await resendSubmissionVerification({ ...target, botCheckToken: check.token });
      setOutcome({ kind: 'sent' });
    } catch (error) {
      setOutcome({ kind: 'failed', message: resendErrorMessage(error) });
    } finally {
      // A bot-check token is good for one check: the widget runs again for the next send.
      check.reset();
      setIsSending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {outcome.kind === 'sent' ? <FormAlert tone="info">{sentMessage}</FormAlert> : null}
      {outcome.kind === 'failed' ? <FormAlert tone="error">{outcome.message}</FormAlert> : null}
      <BotCheck check={check} />
      <Button type="button" size="md" disabled={isSending} onClick={() => void resend()}>
        {isSending ? 'Sending…' : 'Send the email again'}
      </Button>
    </div>
  );
}
