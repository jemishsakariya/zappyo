import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { DeveloperScreen } from '@/features/developers';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Developer' };

/** `/developers/[developerId]` (P6-AD-11): reading needs `submissions.view`, the notes `submissions.review`. */
export default async function DeveloperPage({
  params,
}: {
  params: Promise<{ developerId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('submissions.view');
  const { developerId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Developer' }]} />
      <DeveloperScreen developerId={developerId} />
    </>
  );
}
