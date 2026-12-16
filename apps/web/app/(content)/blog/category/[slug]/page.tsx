import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdSlot } from '@/features/ads';
import { blogCategoryBreadcrumb, BlogListPage } from '@/features/blog';
import { parsePage, type SearchParams } from '@/features/catalog';
import {
  breadcrumbJsonLd,
  canonicalUrl,
  JsonLd,
  pageMetadata,
  redirectOrNotFound,
  siteTitle,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { getBlogCategory, listBlogCategories, listBlogPosts } from '@/services/blog.service';

type BlogCategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/** "{Name} posts", with the category's description or a sentence about it. */
function categoryDescription(category: { name: string; description: string }): string {
  return category.description === ''
    ? `Blog posts about ${category.name.toLowerCase()}.`
    : category.description;
}

/**
 * The category's name and description (blog categories have no SEO fields of their own); indexed once it has
 * a published post.
 */
export async function generateMetadata({
  params,
  searchParams,
}: BlogCategoryPageProps): Promise<Metadata> {
  const category = await getBlogCategory((await params).slug);
  if (category === null) {
    return {};
  }
  const page = parsePage((await searchParams).page);
  return pageMetadata(({ site }) => ({
    seo: null,
    fallback: {
      title: siteTitle(`${category.name} posts`, site.siteName),
      description: categoryDescription(category),
      path: routes.blogCategory(category.slug),
      // An empty category is a thin page: kept out of search until it has a post.
      isIndexable: category.postsCount > 0,
    },
    page,
  }));
}

/**
 * `/blog/category/{slug}` (P4-FE-09): the category's published posts, newest first. An unknown category is
 * a 404 (after a redirect check); a category with no post yet shows the empty state.
 */
export default async function BlogCategoryPage({
  params,
  searchParams,
}: BlogCategoryPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const category = await getBlogCategory(slug);
  if (category === null) {
    return redirectOrNotFound(routes.blogCategory(slug));
  }
  const page = parsePage((await searchParams).page);
  const [posts, categories, { origin, nonce }, adsConfig] = await Promise.all([
    listBlogPosts({ category: category.slug, page }),
    listBlogCategories(),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  const breadcrumb = blogCategoryBreadcrumb(category);
  const pageUrl = canonicalUrl(origin, routes.blogCategory(category.slug), null, page);

  return (
    <>
      <JsonLd nodes={[breadcrumbJsonLd(breadcrumb, origin, pageUrl)]} nonce={nonce} />
      <BlogListPage
        breadcrumb={breadcrumb}
        title={`${category.name} posts`}
        description={categoryDescription(category)}
        categories={categories}
        currentCategory={category.slug}
        posts={posts.data}
        pagination={{
          currentPage: page,
          totalPages: posts.meta.totalPages,
          hrefForPage: (target) => routes.blogCategory(category.slug, { page: target }),
        }}
        adSlot={<AdSlot config={adsConfig} placement="blog_list_infeed" pageType="blog_list" />}
      />
    </>
  );
}
