import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditBlogPostScreen } from '@/features/blog';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Post' };

/** `/blog/posts/[postId]`. */
export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ postId: string }>;
}): Promise<JSX.Element> {
  // An SEO Manager opens it read only, to change the SEO card (decision 0025 point 3).
  await requirePermission({ anyOf: ['blog.manage', 'seo.manage'] });
  const { postId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Post' }]} />
      <EditBlogPostScreen postId={postId} />
    </>
  );
}
