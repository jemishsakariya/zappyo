import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { BlogPostsBinScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Bin' };

/** `/blog/posts/trash`: the blog posts in the bin, with Restore (P8-AD-11). `blog.manage` deletes posts too. */
export default async function BlogPostsBinPage(): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Bin' }]} />
      <BlogPostsBinScreen />
    </>
  );
}
