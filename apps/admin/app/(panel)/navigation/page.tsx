import type { Metadata } from 'next';
import type { JSX } from 'react';

import { NavigationScreen } from '@/features/navigation';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Navigation' };

/** `/navigation`. */
export default async function NavigationPage(): Promise<JSX.Element> {
  await requirePermission('navigation.manage');
  return <NavigationScreen />;
}
