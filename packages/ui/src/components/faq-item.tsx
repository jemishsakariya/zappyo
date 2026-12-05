import type { JSX, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export type FaqItemProps = {
  question: string;
  answer: ReactNode;
  /** Open when the page loads. */
  defaultOpen?: boolean;
  className?: string;
};

/**
 * One question and answer, built on the native `<details>`: it opens and closes with a click, Enter or
 * Space, and works without JavaScript. The "+" turns into "−" when open.
 */
export function FaqItem({
  question,
  answer,
  defaultOpen = false,
  className,
}: FaqItemProps): JSX.Element {
  return (
    <details
      open={defaultOpen}
      className={cn('group rounded-[14px] bg-surf2 px-4 py-3.5', className)}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-body font-bold text-ink [&::-webkit-details-marker]:hidden">
        {question}
        <span aria-hidden="true" className="text-title-small text-acc">
          <span className="group-open:hidden">+</span>
          <span className="hidden group-open:inline">−</span>
        </span>
      </summary>
      <div className="mt-2.5 text-body-sm text-mute">{answer}</div>
    </details>
  );
}
