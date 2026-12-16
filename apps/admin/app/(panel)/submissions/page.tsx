import type { Metadata } from 'next';
import type { JSX } from 'react';

import { SubmissionsScreen } from '@/features/submissions';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Submissions' };

/** `/submissions` (P6-AD-02): the queue, opening on the submissions that need review. */
export default async function SubmissionsPage(): Promise<JSX.Element> {
  await requirePermission('submissions.view');
  return <SubmissionsScreen />;
}
