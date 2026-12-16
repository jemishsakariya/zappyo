import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewBlogPostScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New post' };

/** `/blog/posts/new`. */
export default async function NewBlogPostPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New post' }]} />
      <NewBlogPostScreen />
    </>
  );
}
