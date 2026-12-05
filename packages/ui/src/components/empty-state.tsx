import type { JSX, ReactNode } from 'react';

import { StateBlock } from './state-block.js';

export type EmptyStateProps = {
  /** For example "No favorites yet". */
  title: string;
  /** One line of help, for example "Tap the heart on any game page to save it here." */
  description: string;
  /** One Accent button (size `lg`), usually a link such as "Browse all games". */
  action?: ReactNode;
  className?: string;
};

/** What a list shows when it has nothing in it. */
export function EmptyState(props: EmptyStateProps): JSX.Element {
  return <StateBlock {...props} />;
}
