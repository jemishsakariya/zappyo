import type { Metadata } from 'next';
import type { JSX } from 'react';

import { CollectionsScreen } from '@/features/collections';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Collections' };

/** `/collections`. */
export default async function CollectionsPage(): Promise<JSX.Element> {
  await requirePermission('collections.manage');
  return <CollectionsScreen />;
}
