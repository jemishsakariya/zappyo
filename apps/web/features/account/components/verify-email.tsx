'use client';

import Link from 'next/link';
import { useEffect, useState, type JSX } from 'react';

import { FormAlert } from '@/components/form-alert';
import { routes } from '@/lib/routes';
import { verifyEmail } from '@/services/player-auth.service';

import { accountErrorMessage, EXPIRED_LINK_MESSAGE } from '../lib/account-messages';
import { playerChanged, sessionSnapshot } from '../lib/session-store';

export type VerifyEmailProps = {
  /** The token from the emailed link, or `null` when the link had none. */
  token: string | null;
};

type Outcome = { status: 'checking' } | { status: 'done' } | { status: 'failed'; message: string };

/**
 * `/verify-email?token=…`: confirms the email as soon as the page opens. A mail scanner that only fetches
 * the link runs no script, so it confirms nothing; the player opening it does.
 */
export function VerifyEmail({ token }: VerifyEmailProps): JSX.Element {
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'failed', message: EXPIRED_LINK_MESSAGE } : { status: 'checking' },
  );

  useEffect(() => {
    if (token === null) {
      return;
    }
    let isCurrent = true;
    verifyEmail(token).then(
      () => {
        if (!isCurrent) {
          return;
        }
        setOutcome({ status: 'done' });
        const session = sessionSnapshot();
        if (session.status === 'player') {
          playerChanged({ ...session.player, isEmailVerified: true });
        }
      },
      (error: unknown) => {
        if (isCurrent) {
          setOutcome({ status: 'failed', message: accountErrorMessage(error) });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [token]);

  if (outcome.status === 'checking') {
    return <FormAlert tone="info">Confirming your email…</FormAlert>;
  }
  if (outcome.status === 'failed') {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="error">{outcome.message}</FormAlert>
        <Link href={routes.account()} className="text-body-sm">
          Ask for a new link from your account
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <FormAlert tone="info">Your email is confirmed. Thank you!</FormAlert>
      <Link href={routes.home()} className="text-body-sm">
        Find a game to play
      </Link>
    </div>
  );
}
