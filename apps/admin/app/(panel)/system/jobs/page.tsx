import type { Metadata } from 'next';
import type { JSX } from 'react';

import { JobsScreen } from '@/features/jobs';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Jobs' };

/** `/system/jobs`; `?open={id}` opens a job (P7-AD-09). */
export default async function JobsPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <JobsScreen />;
}
