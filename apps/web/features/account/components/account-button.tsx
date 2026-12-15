'use client';

import Link from 'next/link';
import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { routes } from '@/lib/routes';

import { useSession } from '../hooks/use-session';

/**
 * The header's account corner: "Log in" for a visitor, the player's initial (a link to `/account`) once
 * signed in. Who is signed in is known only in the browser, so the corner keeps one fixed width and shows a
 * placeholder until then: the header never moves.
 */
export function AccountButton(): JSX.Element {
  const session = useSession();
  return (
    <div className="flex w-20 shrink-0 justify-end" data-testid="account-corner">
      {session.status === 'loading' ? <Skeleton className="h-10 w-20 rounded-md" /> : null}
      {session.status === 'visitor' ? (
        <Link
          href={routes.login()}
          className="relative flex h-10 shrink-0 touch-target items-center rounded-md bg-ink px-4.5 text-body-sm font-bold text-bg no-underline"
        >
          Log in
        </Link>
      ) : null}
      {session.status === 'player' ? (
        <Link
          href={routes.account()}
          aria-label={`Your account (${session.player.displayName})`}
          className="relative grid size-10 touch-target place-items-center rounded-pill bg-acc-fill text-body-sm font-extrabold text-white no-underline"
        >
          {session.player.displayName.charAt(0).toUpperCase()}
        </Link>
      ) : null}
    </div>
  );
}
