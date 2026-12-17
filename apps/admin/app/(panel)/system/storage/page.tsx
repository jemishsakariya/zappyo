import type { Metadata } from 'next';
import type { JSX } from 'react';

import { StorageScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Storage' };

/** `/system/storage`: the last daily storage measurement (P7-AD-10). */
export default async function StoragePage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return <StorageScreen />;
}
