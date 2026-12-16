import type { Metadata } from 'next';
import type { JSX } from 'react';

import { RedirectsScreen } from '@/features/seo';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Redirects' };

/** `/seo/redirects`. */
export default async function RedirectsPage(): Promise<JSX.Element> {
  await requirePermission('redirects.manage');
  return <RedirectsScreen />;
}
