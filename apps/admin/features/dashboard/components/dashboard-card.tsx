import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Button } from '@zappyo/ui';

/** The focus ring of the links inside the dashboard's cards. */
export const LINK_CLASS =
  'rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc';

type DashboardCardProps = {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
  /** The card's way to its detail screen, at the bottom. */
  footer?: ReactNode;
};

/** One card of the dashboard: a region named by its title, with a line about what it counts. */
export function DashboardCard({
  id,
  title,
  description,
  children,
  footer,
}: DashboardCardProps): JSX.Element {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <div className="flex flex-col gap-0.5">
        <h3 id={id} className="text-body font-semibold text-ink">
          {title}
        </h3>
        <p className="text-body-sm text-mute">{description}</p>
      </div>
      {children}
      {footer === undefined ? null : <div className="mt-auto pt-1">{footer}</div>}
    </section>
  );
}

/** "Open the audit log": a card's link to the screen with the whole list. */
export function CardLink({ href, children }: { href: string; children: string }): JSX.Element {
  return (
    <Link
      href={href}
      className={`text-body-sm font-semibold text-acc underline-offset-2 hover:underline ${LINK_CLASS}`}
    >
      {children}
    </Link>
  );
}

/**
 * A part whose source could not be read this time (BE-0033): the rest of the dashboard is fine, so the
 * card says so in place, with Try again.
 */
export function PartUnavailable({
  subject,
  onRetry,
}: {
  /** What could not be read, as it reads after "We could not read": "the job queues". */
  subject: string;
  onRetry: () => void;
}): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md bg-surf2 p-3">
      <p className="flex items-start gap-2 text-body-sm text-ink">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
        <span>We could not read {subject} just now. The rest of the dashboard is up to date.</span>
      </p>
      <Button size="md" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
