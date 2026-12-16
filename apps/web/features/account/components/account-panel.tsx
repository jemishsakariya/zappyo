'use client';

import type { Player } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type JSX } from 'react';

import { Button, Skeleton, useToast } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { routes } from '@/lib/routes';
import { logout, resendVerification } from '@/services/player-auth.service';

import { useSession } from '../hooks/use-session';
import { accountErrorMessage } from '../lib/account-messages';
import { signedOut } from '../lib/session-store';
import { AccountDetailsForm } from './account-details-form';
import { DeleteAccountDialog } from './delete-account-dialog';

/** Asks the player to confirm the email, with a button that sends a new link. */
function ConfirmEmailNotice({ email }: { email: string }): JSX.Element {
  const { showToast } = useToast();
  const [isSending, setIsSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surf2 p-4">
      <p className="text-body-sm">
        Confirm your email to keep your favorites and progress in your account. We sent a link to{' '}
        <strong>{email}</strong>.
      </p>
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Button
        variant="soft"
        size="sm"
        className="self-start bg-surf"
        disabled={isSending}
        onClick={() => {
          setIsSending(true);
          setFailure(null);
          resendVerification().then(
            () => {
              setIsSending(false);
              showToast('We sent you a new link');
            },
            (error: unknown) => {
              setIsSending(false);
              setFailure(accountErrorMessage(error));
            },
          );
        }}
      >
        Email me a new link
      </Button>
    </div>
  );
}

type SignedInProps = {
  player: Player;
  /** Forgets the player and goes to the homepage. */
  onLeave: () => void;
};

function SignedIn({ player, onLeave }: SignedInProps): JSX.Element {
  const [isLeaving, setIsLeaving] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <p className="text-body text-mute">
        Logged in as <strong className="text-ink">{player.email}</strong>
      </p>
      {player.isEmailVerified ? null : <ConfirmEmailNotice email={player.email} />}
      <AccountDetailsForm key={player.id} player={player} />
      <div className="flex flex-col gap-3 border-t border-line pt-6">
        <h2 className="text-title-small">Leave</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="solid"
            size="md"
            disabled={isLeaving}
            onClick={() => {
              setIsLeaving(true);
              // The page forgets the session even when the API cannot be reached.
              logout()
                .catch(() => undefined)
                .finally(onLeave);
            }}
          >
            Log out
          </Button>
          <DeleteAccountDialog onDeleted={onLeave} />
        </div>
      </div>
    </div>
  );
}

/**
 * `/account`: the signed-in player's page. A visitor is sent to log in and comes back here afterwards; a
 * player who logs out or deletes the account goes to the homepage instead.
 */
export function AccountPanel(): JSX.Element {
  const router = useRouter();
  const session = useSession();
  // Set when the player leaves, so the page does not send the new visitor to log in.
  const isLeaving = useRef(false);

  useEffect(() => {
    if (session.status === 'visitor' && !isLeaving.current) {
      router.replace(routes.login(routes.account()));
    }
  }, [router, session.status]);

  function leave(): void {
    isLeaving.current = true;
    signedOut();
    router.replace(routes.home());
  }

  if (session.status !== 'player') {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  return <SignedIn player={session.player} onLeave={leave} />;
}
