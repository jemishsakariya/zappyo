'use client';

import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import type { BotCheckControl } from '../hooks/use-bot-check';

export type BotCheckProps = {
  /** From `useBotCheck` in the form. */
  check: BotCheckControl;
  /** Named when the check cannot load, so a visitor whose browser blocks it can still reach us. */
  contactEmail?: string;
};

/** Said when the widget's script cannot load (decision 0029: the message says so and gives the email). */
export function unavailableMessage(contactEmail?: string): string {
  const reach = contactEmail === undefined ? '' : ` You can also write to us at ${contactEmail}.`;
  return `The security check could not load. Check your connection and that nothing blocks challenges.cloudflare.com, then try again.${reach}`;
}

/** Said when the widget gave up on the check. */
export const FAILED_MESSAGE = 'The security check did not pass. Try again.';

/**
 * The bot-check widget of a public form (Turnstile, decision 0029): the box the widget renders in, a
 * line while it loads, and a clear message with "Try again" when it cannot load or does not pass.
 */
export function BotCheck({ check, contactEmail }: BotCheckProps): JSX.Element {
  const { status, placeWidget, retry, reset } = check;
  return (
    <div className="flex flex-col gap-2" data-bot-check={status}>
      <div ref={placeWidget} />
      {status === 'loading' ? (
        <p role="status" className="text-body-sm text-mute">
          Loading the security check…
        </p>
      ) : null}
      {status === 'unavailable' ? (
        <BotCheckProblem message={unavailableMessage(contactEmail)} onTryAgain={retry} />
      ) : null}
      {status === 'failed' ? <BotCheckProblem message={FAILED_MESSAGE} onTryAgain={reset} /> : null}
    </div>
  );
}

function BotCheckProblem({
  message,
  onTryAgain,
}: {
  message: string;
  onTryAgain: () => void;
}): JSX.Element {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-md bg-surf2 px-4 py-3">
      <p className="text-body-sm text-danger">{message}</p>
      <Button type="button" size="sm" onClick={onTryAgain}>
        Try again
      </Button>
    </div>
  );
}
