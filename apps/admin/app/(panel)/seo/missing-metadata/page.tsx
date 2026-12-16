import type { Metadata } from 'next';
import type { JSX } from 'react';

import { MissingMetadataScreen } from '@/features/seo';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Missing metadata' };

/** `/seo/missing-metadata`. */
export default async function MissingMetadataPage(): Promise<JSX.Element> {
  await requirePermission('seo.manage');
  return <MissingMetadataScreen />;
}
