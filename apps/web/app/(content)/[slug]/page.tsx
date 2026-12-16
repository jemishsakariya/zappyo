import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import type { BreadcrumbItem } from '@zappyo/ui';

import { CmsPage, pageTextDescription } from '@/features/cms';
import {
  breadcrumbJsonLd,
  canonicalUrl,
  isStructuredDataOn,
  JsonLd,
  pageMetadata,
  redirectOrNotFound,
  siteTitle,
  structuredDataContext,
} from '@/features/seo';
import { isReservedSlug, routes } from '@/lib/routes';
import { getPage } from '@/services/pages.service';

type CmsPageRouteProps = {
  params: Promise<{ slug: string }>;
};

/** The page's final SEO values from the API; its own title and the start of its text otherwise. */
export async function generateMetadata({ params }: CmsPageRouteProps): Promise<Metadata> {
  const { slug } = await params;
  const page = isReservedSlug(slug) ? null : await getPage(slug);
  if (page === null) {
    return {};
  }
  return pageMetadata(({ site }) => ({
    seo: page.seo,
    fallback: {
      title: siteTitle(page.title, site.siteName),
      description: pageTextDescription(page.contentHtml),
      path: routes.cmsPage(page.slug),
      isIndexable: page.isIndexable,
    },
  }));
}

/**
 * `/{slug}` (P4-FE-08): a published CMS page such as About us or the Privacy Policy. The website's own
 * first-level paths never reach it (they are reserved, decision 0025 point 4). A draft, scheduled,
 * unpublished or unknown page is a 404, unless the path has a redirect or upper case (P4-FE-06).
 */
export default async function CmsPageRoute({ params }: CmsPageRouteProps): Promise<JSX.Element> {
  const { slug } = await params;
  if (isReservedSlug(slug)) {
    notFound();
  }
  const [page, { origin, nonce }] = await Promise.all([getPage(slug), structuredDataContext()]);
  if (page === null) {
    return redirectOrNotFound(routes.cmsPage(slug));
  }
  const breadcrumb: BreadcrumbItem[] = [
    { label: 'Home', href: routes.home() },
    { label: page.title },
  ];
  const pageUrl = canonicalUrl(origin, routes.cmsPage(page.slug), page.seo.canonicalPath);

  return (
    <>
      <JsonLd
        nodes={[
          isStructuredDataOn(page.seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <CmsPage
        title={page.title}
        contentHtml={page.contentHtml}
        updatedAt={page.updatedAt}
        breadcrumb={breadcrumb}
      />
    </>
  );
}
