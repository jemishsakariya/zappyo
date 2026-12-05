'use client';

import type { TwoFactorStatus } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { useTwoFactorStatus } from '../api/auth.queries';

import { AccountSection } from './account-section';
import { NewRecoveryCodesDialog } from './new-recovery-codes-dialog';
import { TurnOffTwoFactorDialog } from './turn-off-two-factor-dialog';

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });

/** "Since 5 December 2026", or nothing when the API sent no date. */
function sinceText(enabledAt: string | null): string {
  return enabledAt === null ? '' : ` since ${DATE_FORMAT.format(new Date(enabledAt))}`;
}

function recoveryCodesText(left: number): string {
  if (left === 0) {
    return 'You have no recovery codes left. Make new ones so you can still sign in without your phone.';
  }
  return `Recovery codes left: ${String(left)} of 10.`;
}

/**
 * The two-factor part of My account (decision 0019). Two-factor is optional and off for a new admin:
 * here the admin turns it on (the setup wizard), moves it to a new phone, or turns it off with the
 * password.
 */
export function TwoFactorSettings(): JSX.Element {
  const status = useTwoFactorStatus();

  return (
    <AccountSection
      title="Two-factor sign-in"
      aside={
        status.data === undefined ? null : (
          <StatusBadge kind="twoFactor" status={status.data.isEnabled ? 'ON' : 'OFF'} />
        )
      }
    >
      {status.isPending ? (
        <LoadingRegion label="Loading your two-factor settings">
          <div aria-hidden="true" className="flex flex-col gap-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-2 h-10 w-44" />
          </div>
        </LoadingRegion>
      ) : null}
      {status.isError ? (
        <LoadErrorState
          subject="your two-factor settings"
          error={status.error}
          onRetry={() => void status.refetch()}
        />
      ) : null}
      {status.data === undefined ? null : <TwoFactorDetails status={status.data} />}
    </AccountSection>
  );
}

function TwoFactorDetails({ status }: { status: TwoFactorStatus }): JSX.Element {
  if (!status.isEnabled) {
    return (
      <>
        <p className="text-body-sm text-mute">
          You sign in with your email and password only. Turn on two-factor to also type a six-digit
          code from an authenticator app on your phone each time you sign in.
        </p>
        <div>
          <Button asChild variant="accent">
            <Link href={routes.accountTwoFactor()}>Turn on two-factor</Link>
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="text-body-sm text-mute">
        On{sinceText(status.enabledAt)}. You sign in with your password and a code from your
        authenticator app.
      </p>
      <p className="text-body-sm">{recoveryCodesText(status.recoveryCodesLeft)}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="soft">
          <Link href={routes.accountTwoFactor()}>Set up on a new phone</Link>
        </Button>
        <NewRecoveryCodesDialog />
        <TurnOffTwoFactorDialog />
      </div>
    </>
  );
}
