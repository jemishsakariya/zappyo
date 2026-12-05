'use client';

import { PAGE_SIZE_MAX, type AdminSessionSummary } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import type { JSX } from 'react';

import { Button, Skeleton } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';

import { useEndMyOtherSessions, useEndMySession, useMySessions } from '../api/auth.queries';
import { describeDevice } from '../lib/describe-device';

import { AccountSection } from './account-section';

/** An admin has few sessions: one page holds them all. */
const ALL_SESSIONS = { page: 1, pageSize: PAGE_SIZE_MAX };

/** "5 Dec 2026, 10:15", in the admin's own time zone. */
function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/** This device first, then the most recently used. */
function inShowOrder(sessions: readonly AdminSessionSummary[]): AdminSessionSummary[] {
  return sessions.toSorted((a, b) => {
    if (a.isCurrent !== b.isCurrent) {
      return a.isCurrent ? -1 : 1;
    }
    return b.lastSeenAt.localeCompare(a.lastSeenAt);
  });
}

/**
 * "Where you are signed in" on My account: each open session with its browser and times, a way to sign
 * out one of them, and "Sign out other sessions" for all but this one.
 */
export function MySessionsList(): JSX.Element {
  const sessions = useMySessions(ALL_SESSIONS);
  const endOthers = useEndMyOtherSessions();
  const others = sessions.data?.data.filter((session) => !session.isCurrent) ?? [];

  return (
    <AccountSection
      title="Where you are signed in"
      description="Sign out any session you do not recognise, then change your password."
      action={
        others.length === 0 ? null : (
          <ConfirmDialog
            title="Sign out your other sessions?"
            description="Every other browser where you are signed in is signed out at once. This one stays signed in."
            confirmLabel="Sign out others"
            tone="danger"
            trigger={<Button variant="soft">Sign out other sessions</Button>}
            onConfirm={async () => {
              await endOthers.mutateAsync();
              toast.success('Your other sessions are signed out.');
            }}
          />
        )
      }
    >
      {sessions.isPending ? (
        <LoadingRegion label="Loading your sessions">
          <div aria-hidden="true" className="flex flex-col gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </LoadingRegion>
      ) : null}
      {sessions.isError ? (
        <LoadErrorState
          subject="your sessions"
          error={sessions.error}
          onRetry={() => void sessions.refetch()}
        />
      ) : null}
      {sessions.data === undefined ? null : (
        <>
          <ul className="flex flex-col divide-y divide-line">
            {inShowOrder(sessions.data.data).map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ul>
          {others.length === 0 ? (
            <p className="text-body-sm text-mute">You are not signed in anywhere else.</p>
          ) : null}
        </>
      )}
    </AccountSection>
  );
}

function SessionRow({ session }: { session: AdminSessionSummary }): JSX.Element {
  const end = useEndMySession();
  const device = describeDevice(session.userAgent);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex flex-wrap items-center gap-2 text-body-sm font-semibold">
          {device}
          {session.isCurrent ? (
            <span className="rounded-full bg-surf2 px-2 py-0.5 text-meta font-semibold text-mute">
              This device
            </span>
          ) : null}
        </p>
        <p className="text-meta text-mute">
          Signed in <time dateTime={session.createdAt}>{timeText(session.createdAt)}</time>
          {' · '}
          Last active <time dateTime={session.lastSeenAt}>{timeText(session.lastSeenAt)}</time>
        </p>
      </div>
      {session.isCurrent ? null : (
        <Button
          variant="soft"
          size="sm"
          disabled={end.isPending}
          aria-label={`Sign out ${device}, signed in ${timeText(session.createdAt)}`}
          onClick={() => {
            end.mutate(session.id, {
              onSuccess: () => {
                toast.success(`Signed out ${device}.`);
              },
              onError: (error) => {
                toast.error(error, 'We could not sign out that session.');
              },
            });
          }}
        >
          {end.isPending ? 'Signing out…' : 'Sign out'}
        </Button>
      )}
    </li>
  );
}
