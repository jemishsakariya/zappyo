import type { Metadata } from 'next';
import type { JSX } from 'react';

import { BlogPostsScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Blog posts' };

/** `/blog/posts`. */
export default async function BlogPostsPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return <BlogPostsScreen />;
}
