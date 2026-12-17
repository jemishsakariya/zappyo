import type { Metadata } from 'next';
import type { JSX } from 'react';

import { FailedUploadsScreen } from '@/features/jobs';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Failed uploads' };

/** `/system/jobs/failed-uploads`: the builds that failed, with Retry for `builds.upload` (P7-AD-09). */
export default async function FailedUploadsPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <FailedUploadsScreen />;
}
