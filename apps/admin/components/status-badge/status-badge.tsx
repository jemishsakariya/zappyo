import { LoaderCircle } from 'lucide-react';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { statusLook, type StatusKind, type StatusTone } from './status-map';

/** Text colour of each tone on the badge's raised surface. Every pair passes AA (tokens.test.ts). */
const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'text-ink',
  info: 'text-info',
  accent: 'text-acc',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  muted: 'text-mute',
};

const SOLID_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-ink text-bg',
  info: 'bg-info text-bg',
  accent: 'bg-acc-fill text-white',
  success: 'bg-success text-bg',
  warning: 'bg-warning text-bg',
  danger: 'bg-danger text-bg',
  muted: 'bg-mute text-bg',
};

const BASE_CLASS =
  'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-meta font-semibold whitespace-nowrap';

type StatusBadgeProps = {
  /** Which list of statuses `status` belongs to. */
  kind: StatusKind;
  /** The status value from the API, such as `IN_REVIEW`. */
  status: string;
  className?: string;
};

/**
 * One badge for every status (kyp/adminpanel/ui-ux.md section 6): text plus colour, never colour alone.
 * Running work (Uploading, Scanning) adds a spinner, which stops under reduced motion.
 */
export function StatusBadge({ kind, status, className }: StatusBadgeProps): JSX.Element {
  const look = statusLook(kind, status);
  return (
    <span
      data-tone={look.tone}
      className={cn(
        BASE_CLASS,
        look.solid === true ? SOLID_CLASSES[look.tone] : `bg-surf2 ${TONE_CLASSES[look.tone]}`,
        className,
      )}
    >
      {look.busy === true ? (
        <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
      ) : (
        <span aria-hidden="true" className="size-1.5 rounded-pill bg-current" />
      )}
      {look.label}
    </span>
  );
}

/** The extra tag on the build that is live: "Active", solid accent. A tag, not a status. */
export function ActiveTag({ className }: { className?: string }): JSX.Element {
  return <span className={cn(BASE_CLASS, SOLID_CLASSES.accent, className)}>Active</span>;
}
