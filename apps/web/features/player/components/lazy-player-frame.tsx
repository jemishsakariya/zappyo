'use client';

import { Skeleton } from '@zappyo/ui';
import dynamic from 'next/dynamic';

/**
 * The player, in its own JavaScript file that only the game page loads (kyp/frontend/performance.md
 * section 5). It is still rendered on the server, so the Play screen shows before that file arrives.
 */
export const LazyPlayerFrame = dynamic(
  () => import('./player-frame').then((module) => module.PlayerFrame),
  {
    loading: () => <Skeleton className="aspect-video rounded-2xl" />,
  },
);
