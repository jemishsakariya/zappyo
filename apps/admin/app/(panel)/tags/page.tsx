import type { Metadata } from 'next';
import type { JSX } from 'react';

import { TagsScreen } from '@/features/tags';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Tags' };

/** `/tags`. */
export default async function TagsPage(): Promise<JSX.Element> {
  await requirePermission('tags.manage');
  return <TagsScreen />;
}
