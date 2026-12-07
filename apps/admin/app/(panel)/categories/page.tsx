import type { Metadata } from 'next';
import type { JSX } from 'react';

import { CategoriesScreen } from '@/features/categories';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Categories' };

/** `/categories`. */
export default async function CategoriesPage(): Promise<JSX.Element> {
  await requirePermission('categories.manage');
  return <CategoriesScreen />;
}
