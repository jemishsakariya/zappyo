'use client';

import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { BotCheck, useBotCheck } from '@/features/bot-check';

/**
 * A form's use of the bot check: Send waits for the token, and "The API refused" resets the widget as a
 * form does after a `403 BOT_CHECK_FAILED`.
 */
export function BotCheckDemo({ siteKey }: { siteKey: string }): JSX.Element {
  const check = useBotCheck(siteKey);
  return (
    <div className="flex max-w-md flex-col gap-3">
      <BotCheck check={check} contactEmail="hello@zappyo.games" />
      <p className="text-body-sm">
        Token: <span data-testid="bot-check-token">{check.token ?? 'none'}</span>
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="solid" disabled={check.token === null}>
          Send
        </Button>
        <Button type="button" onClick={check.reset}>
          The API refused
        </Button>
      </div>
    </div>
  );
}
