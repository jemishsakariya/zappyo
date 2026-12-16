import type { Metadata } from 'next';
import type { JSX } from 'react';

import { BlogAuthorsScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Blog authors' };

/** `/blog/authors`. */
export default async function BlogAuthorsPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return <BlogAuthorsScreen />;
}
