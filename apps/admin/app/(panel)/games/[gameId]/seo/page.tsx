import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameSeoTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'SEO' };

/** `/games/[gameId]/seo`. */
export default async function GameSeoPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameSeoTab />;
}
