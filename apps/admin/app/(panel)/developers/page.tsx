import type { Metadata } from 'next';
import type { JSX } from 'react';

import { DevelopersScreen } from '@/features/developers';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Developers' };

/** `/developers` (P6-AD-11). */
export default async function DevelopersPage(): Promise<JSX.Element> {
  await requirePermission('submissions.view');
  return <DevelopersScreen />;
}
