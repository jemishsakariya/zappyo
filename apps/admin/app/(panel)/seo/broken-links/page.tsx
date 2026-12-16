import type { Metadata } from 'next';
import type { JSX } from 'react';

import { BrokenLinksScreen } from '@/features/seo';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Broken links' };

/** `/seo/broken-links`. */
export default async function BrokenLinksPage(): Promise<JSX.Element> {
  await requirePermission('seo.manage');
  return <BrokenLinksScreen />;
}
