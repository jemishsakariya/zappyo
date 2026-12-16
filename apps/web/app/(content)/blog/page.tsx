import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdSlot } from '@/features/ads';
import { BlogListPage } from '@/features/blog';
import { parsePage, type SearchParams } from '@/features/catalog';
import {
  JsonLd,
  pageBreadcrumbJsonLd,
  siteTitle,
  staticRouteMetadata,
  staticRouteSeo,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { listBlogCategories, listBlogPosts } from '@/services/blog.service';

type BlogPageProps = { searchParams: Promise<SearchParams> };

const BLOG_TITLE = 'Blog';
const BLOG_DESCRIPTION = 'News, guides and tips about the games on the site.';

/** The `blog` fixed page's SEO values from the API; page 2 and later get the page suffix. */
export async function generateMetadata({ searchParams }: BlogPageProps): Promise<Metadata> {
  const page = parsePage((await searchParams).page);
  return staticRouteMetadata(
    'blog',
    ({ site }) => ({
      title: siteTitle(BLOG_TITLE, site.siteName),
      description: BLOG_DESCRIPTION,
      path: routes.blog(),
    }),
    page,
  );
}

/** `/blog` (P4-FE-09): published posts, newest first, twelve to a page, with the category links. */
export default async function BlogPage({ searchParams }: BlogPageProps): Promise<JSX.Element> {
  const page = parsePage((await searchParams).page);
  const [posts, categories, seo, { origin, nonce }, adsConfig] = await Promise.all([
    listBlogPosts({ page }),
    listBlogCategories(),
    staticRouteSeo('blog'),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  const breadcrumb = [{ label: 'Home', href: routes.home() }, { label: BLOG_TITLE }];
  return (
    <>
      <JsonLd
        nodes={[
          pageBreadcrumbJsonLd({ items: breadcrumb, origin, path: routes.blog(), seo, page }),
        ]}
        nonce={nonce}
      />
      <BlogListPage
        breadcrumb={breadcrumb}
        title={BLOG_TITLE}
        description={BLOG_DESCRIPTION}
        categories={categories}
        currentCategory={null}
        posts={posts.data}
        pagination={{
          currentPage: page,
          totalPages: posts.meta.totalPages,
          hrefForPage: (target) => routes.blog({ page: target }),
        }}
        adSlot={<AdSlot config={adsConfig} placement="blog_list_infeed" pageType="blog_list" />}
      />
    </>
  );
}
