import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { CmsPage, ExpiredPreview, PreviewBanner, previewNotice } from '@/features/cms';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';
import { getPagePreview } from '@/services/pages.service';

type PagePreviewRouteProps = {
  params: Promise<{ pageId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed and never followed: a preview is for the admin who opened it. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Page preview',
    description: 'A preview of a page, opened from the admin panel.',
    path: null,
    follow: false,
  });
}

/**
 * `/preview/pages/{pageId}?token=` (P4-FE-08, P4-AD-09): the page as it is now, in any status, drawn as the
 * public route draws it, under a Preview banner. The token comes from the admin panel and is read on every
 * request (never cached). A refused token shows the expired-link page; a deleted page is a 404.
 */
export default async function PagePreviewRoute({
  params,
  searchParams,
}: PagePreviewRouteProps): Promise<JSX.Element> {
  const { pageId } = await params;
  const { token } = await searchParams;
  const preview = await getPagePreview(pageId, typeof token === 'string' ? token : '');
  if (preview.kind === 'not-found') {
    notFound();
  }
  if (preview.kind === 'expired') {
    return <ExpiredPreview />;
  }
  const page = preview.item;
  return (
    <CmsPage
      title={page.title}
      contentHtml={page.contentHtml}
      updatedAt={page.updatedAt}
      breadcrumb={[{ label: 'Home', href: routes.home() }, { label: page.title }]}
      notice={<PreviewBanner>{previewNotice(page.status)}</PreviewBanner>}
    />
  );
}
