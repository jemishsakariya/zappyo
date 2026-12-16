import type { Metadata } from 'next';
import type { JSX } from 'react';

import { BlogCategoriesScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Blog categories' };

/** `/blog/categories`. */
export default async function BlogCategoriesPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return <BlogCategoriesScreen />;
}
