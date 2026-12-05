import type { JSX } from 'react';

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
};

/** What a block shows when its data failed to load. Never shows a stack trace or a bare error code. */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Try again',
  className,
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
    />
  );
}
