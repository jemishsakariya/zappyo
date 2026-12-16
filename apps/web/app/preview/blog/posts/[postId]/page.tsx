import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { BlogPostView, postBreadcrumb } from '@/features/blog';
import { ExpiredPreview, PreviewBanner, previewNotice } from '@/features/cms';
import { unindexedPageMetadata } from '@/features/seo';
import { getBlogPostPreview } from '@/services/blog.service';

type BlogPostPreviewRouteProps = {
  params: Promise<{ postId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed and never followed: a preview is for the admin who opened it. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Post preview',
    description: 'A preview of a blog post, opened from the admin panel.',
    path: null,
    follow: false,
  });
}

/**
 * `/preview/blog/posts/{postId}?token=` (P4-FE-09, P4-AD-12): the post as it is now, in any status, drawn
 * as the public route draws it, under a Preview banner. Never cached. A refused token shows the
 * expired-link page; a deleted post is a 404.
 */
export default async function BlogPostPreviewRoute({
  params,
  searchParams,
}: BlogPostPreviewRouteProps): Promise<JSX.Element> {
  const { postId } = await params;
  const { token } = await searchParams;
  const preview = await getBlogPostPreview(postId, typeof token === 'string' ? token : '');
  if (preview.kind === 'not-found') {
    notFound();
  }
  if (preview.kind === 'expired') {
    return <ExpiredPreview />;
  }
  const post = preview.item;
  return (
    <BlogPostView
      post={post}
      breadcrumb={postBreadcrumb(post)}
      notice={<PreviewBanner>{previewNotice(post.status, 'post')}</PreviewBanner>}
    />
  );
}
