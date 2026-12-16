import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { SubmissionPreview } from '@/features/submissions';
import { getEnv } from '@/lib/env';
import { requirePermission } from '@/lib/permissions.server';
import { routes } from '@/lib/routes';

export const metadata: Metadata = { title: 'Submission preview' };

/**
 * `/submissions/[submissionId]/preview` (P6-AD-03): the submitted game's private preview. Like a build's
 * preview, one of the only pages whose security policy may frame the game hosts (proxy.ts,
 * `isPreviewPath`); reach it with a full page load. The preview address needs `submissions.review`.
 */
export default async function SubmissionPreviewPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('submissions.review');
  const { submissionId } = await params;
  const env = getEnv();
  return (
    <>
      <PageBreadcrumbs
        items={[
          { label: 'Submission', href: routes.submission(submissionId) },
          { label: 'Preview' },
        ]}
      />
      <SubmissionPreview
        submissionId={submissionId}
        hosting={{
          gameDomain: env.gameDomain,
          protocol: env.gameDomainProtocol,
          siteOrigin: env.adminOrigin,
        }}
      />
    </>
  );
}
