import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsCategoriesScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Categories report' };

/** `/analytics/categories` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsCategoriesPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsCategoriesScreen />;
}
