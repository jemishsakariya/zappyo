import type { Metadata } from 'next';
import type { JSX } from 'react';

import { unindexedPageMetadata } from '@/features/seo';
import { DeveloperLinkCard, SubmissionStatusView } from '@/features/submissions';
import { routes } from '@/lib/routes';
import { getSubmissionsConfig } from '@/services/submissions.service';

/**
 * Never indexed, and no referrer (decision 0028 section 8; the response header says it too). Read per
 * request: `next build` runs without the environment.
 */
export async function generateMetadata(): Promise<Metadata> {
  const metadata = await unindexedPageMetadata({
    title: 'Your game submission',
    description: 'Where your game submission stands.',
    path: routes.submitGameStatus(),
    follow: false,
  });
  return { ...metadata, referrer: 'no-referrer' };
}

/**
 * `/submit-game/status?token=…` (P6-FE-09), from the developer emails. The server reads only the file
 * limits; the page takes the token out of the address in the browser and sends it in a request body.
 */
export default async function SubmitGameStatusPage(): Promise<JSX.Element> {
  const config = await getSubmissionsConfig();
  return (
    <DeveloperLinkCard title="Your game submission">
      <SubmissionStatusView limits={config} />
    </DeveloperLinkCard>
  );
}
