import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { BlogPostRevisionsScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Post revisions' };

/** `/blog/posts/[postId]/revisions`. */
export default async function BlogPostRevisionsPage({
  params,
}: {
  params: Promise<{ postId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('blog.manage');
  const { postId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Revisions' }]} />
      <BlogPostRevisionsScreen postId={postId} />
    </>
  );
}
