import type { Metadata } from 'next';
import type { JSX } from 'react';

import { MediaScreen } from '@/features/media';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Media' };

/** `/media`. */
export default async function MediaPage(): Promise<JSX.Element> {
  await requirePermission('media.manage');
  return <MediaScreen />;
}
