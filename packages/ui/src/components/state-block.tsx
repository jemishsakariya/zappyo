import type { JSX, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export type StateBlockProps = {
  title: string;
  description: string;
  /** One action, for example an Accent button "Browse all games" or "Try again". */
  action?: ReactNode | undefined;
  /** `alert` for an error block, so screen readers announce it. */
  role?: 'alert' | undefined;
  className?: string | undefined;
  /** 1 when the block is the whole page (the 404 and error pages); 2 inside a page. */
  titleLevel?: 1 | 2 | undefined;
  /** An icon above the title (the admin panel uses one; the website does not). */
  icon?: ReactNode | undefined;
  /** Small print under the action, such as the request id of a failed call. */
  footnote?: ReactNode | undefined;
};

/** The dashed, centred block used by the empty and error states (ui-ux-design-system.md 8). */
export function StateBlock({
  title,
  description,
  action,
  role,
  className,
  titleLevel = 2,
  icon,
  footnote,
}: StateBlockProps): JSX.Element {
  const Title = titleLevel === 1 ? 'h1' : 'h2';
  return (
    <div
      role={role}
      className={cn(
        'flex flex-col items-center gap-3 rounded-3xl border-[1.5px] border-dashed border-line px-5 py-15 text-center',
        className,
      )}
    >
      {icon === undefined ? null : (
        <span aria-hidden="true" className="text-mute [&_svg]:size-8">
          {icon}
        </span>
      )}
      <Title className="text-title-empty text-ink">{title}</Title>
      <p className="max-w-95 text-body text-mute">{description}</p>
      {action === undefined ? null : <div className="mt-2">{action}</div>}
      {footnote === undefined ? null : <p className="text-meta text-mute">{footnote}</p>}
    </div>
  );
}
