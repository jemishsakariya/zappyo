import type { ComponentProps, JSX } from 'react';

import { cn } from '../lib/cn.js';

/** Every `<input>` prop except `type`, `ref` included. */
export type RadioProps = Omit<ComponentProps<'input'>, 'type'>;

/** A real radio button in our look: 18px, filled with the accent and a white dot when it is chosen. */
export function Radio({ className, ...props }: RadioProps): JSX.Element {
  return <input type="radio" className={cn('choice-control choice-dot', className)} {...props} />;
}
