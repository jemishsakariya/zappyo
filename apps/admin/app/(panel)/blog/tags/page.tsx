import type { Metadata } from 'next';
import type { JSX } from 'react';

import { BlogTagsScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Blog tags' };

/** `/blog/tags`. */
export default async function BlogTagsPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return <BlogTagsScreen />;
}
