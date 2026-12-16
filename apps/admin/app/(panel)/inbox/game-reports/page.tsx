import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameReportsInboxScreen } from '@/features/game-reports';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Game reports' };

/** `/inbox/game-reports`; `?open={id}` opens a report (BE-0028). */
export default async function GameReportsInboxPage(): Promise<JSX.Element> {
  await requirePermission('reports.manage');
  return <GameReportsInboxScreen />;
}
