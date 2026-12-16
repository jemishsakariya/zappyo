import type { AdminCurrentSession } from '@zappyo/validation';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { PageHeader } from '@/components/layout/page-header';

import { shortcutsFor, type Shortcut } from '../lib/shortcuts';

/** "Your role: Super Admin." or "Your roles: Editor, Support." */
export function rolesSentence(roles: readonly { name: string }[]): string {
  if (roles.length === 0) {
    return 'You have no role yet, so only My account is open to you. Ask a Super Admin for access.';
  }
  const names = roles.map((role) => role.name).join(', ');
  return roles.length === 1 ? `Your role: ${names}.` : `Your roles: ${names}.`;
}

type WelcomeScreenProps = {
  session: AdminCurrentSession;
  /** The dashboard's numbers, shown under the greeting; the page passes them only with `dashboard.view`. */
  numbers?: ReactNode;
  /** "Waiting for you" (P6-AD-08), above the numbers; the page passes it to an admin with a counted list. */
  waiting?: ReactNode;
};

/**
 * `/` (kyp/adminpanel/screens.md): a greeting, the admin's roles, what waits for them (Phase 6), the
 * numbers the admin may see (games and builds from Phase 2) and a card for each section they may open.
 */
export function WelcomeScreen({ session, numbers, waiting }: WelcomeScreenProps): JSX.Element {
  const shortcuts = shortcutsFor(session.permissions);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Welcome, ${session.admin.displayName}`}
        description={rolesSentence(session.roles)}
      />
      {waiting}
      {numbers}
      <section aria-labelledby="shortcuts-title" className="flex flex-col gap-3">
        <h2 id="shortcuts-title" className="text-title-small">
          Where to go
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shortcuts.map((shortcut) => (
            <li key={shortcut.href}>
              <ShortcutCard shortcut={shortcut} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ShortcutCard({ shortcut }: { shortcut: Shortcut }): JSX.Element {
  const Icon = shortcut.icon;
  return (
    <Link
      href={shortcut.href}
      className="group flex h-full items-start gap-3 rounded-lg border border-line bg-surf p-4 transition-colors hover:border-acc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surf2 text-acc"
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold text-ink">{shortcut.label}</span>
        <span className="text-body-sm text-mute">{shortcut.description}</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-mute group-hover:text-acc"
      />
    </Link>
  );
}
