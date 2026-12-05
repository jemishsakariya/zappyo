import type { HTMLAttributes, JSX } from 'react';

import { cn } from '../lib/cn.js';

export type SkeletonProps = HTMLAttributes<HTMLDivElement>;

/**
 * A grey block that stands in for content while it loads. Give it the size and radius of the real thing
 * (a tile is `aspect-square rounded-xl`). It pulses slowly; the pulse stops under reduced motion.
 */
export function Skeleton({ className, ...props }: SkeletonProps): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn('rounded-md bg-surf2 motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
