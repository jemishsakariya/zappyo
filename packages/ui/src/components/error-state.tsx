import type { JSX, ReactNode } from 'react';

import { Button } from './button.js';
import { StateBlock } from './state-block.js';

export type ErrorStateProps = {
  /** What failed, in plain words: "We could not load these games". */
  title: string;
  /** What to do: "Check your connection and try again." */
  description: string;
  /** Called by the "Try again" button. Without it, no button is shown. */
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
  /** 1 when the error is the whole page. */
  titleLevel?: 1 | 2 | undefined;
  /** An icon above the title (admin panel). */
  icon?: ReactNode;
  /** The request id of the failed call, shown in small text for support. */
  requestId?: string | null;
};

/** What a block shows when its data failed to load. Never shows a stack trace or a bare error code. */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Try again',
  className,
  titleLevel,
  icon,
  requestId,
}: ErrorStateProps): JSX.Element {
  const action =
    onRetry === undefined ? undefined : (
      <Button variant="accent" size="lg" onClick={onRetry}>
        {retryLabel}
      </Button>
    );
  return (
    <StateBlock
      role="alert"
      title={title}
      description={description}
      action={action}
      className={className}
      titleLevel={titleLevel}
      icon={icon}
      footnote={
        requestId === undefined || requestId === null ? undefined : (
          <>
            Request id: <span className="font-mono select-all">{requestId}</span>
          </>
        )
      }
    />
  );
}
