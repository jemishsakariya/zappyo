import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { SubmissionScreen } from '@/features/submissions';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Submission' };

/**
 * `/submissions/[submissionId]` (P6-AD-03): reading needs `submissions.view`; the notes and decisions
 * `submissions.review`; converting also `games.create`.
 */
export default async function SubmissionPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('submissions.view');
  const { submissionId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Submission' }]} />
      <SubmissionScreen submissionId={submissionId} />
    </>
  );
}
