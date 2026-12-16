import type { Metadata } from 'next';
import type { JSX } from 'react';

import { unindexedPageMetadata } from '@/features/seo';
import { DeveloperLinkCard, SubmissionVerifyResult } from '@/features/submissions';
import { getConfig } from '@/lib/config';
import { routes } from '@/lib/routes';

/**
 * Never indexed, and no referrer (decision 0028 section 8; the response header says it too). Read per
 * request: `next build` runs without the environment.
 */
export async function generateMetadata(): Promise<Metadata> {
  const metadata = await unindexedPageMetadata({
    title: 'Confirm your email',
    description: 'Confirm the email address of your game submission.',
    path: routes.submitGameVerify(),
    follow: false,
  });
  return { ...metadata, referrer: 'no-referrer' };
}

/**
 * `/submit-game/verify?token=…` (P6-FE-05), from the emailed link. The server never reads the token: the
 * page takes it out of the address in the browser and sends it in a request body.
 */
export default function SubmitGameVerifyPage(): JSX.Element {
  return (
    <DeveloperLinkCard title="Confirm your email">
      <SubmissionVerifyResult botCheckSiteKey={getConfig().botCheckSiteKey} />
    </DeveloperLinkCard>
  );
}
