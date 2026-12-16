import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdSlot } from '@/features/ads';
import { BlogPostView, postBreadcrumb } from '@/features/blog';
import {
  blogPostingJsonLd,
  breadcrumbJsonLd,
  canonicalUrl,
  isStructuredDataOn,
  JsonLd,
  pageMetadata,
  redirectOrNotFound,
  siteTitle,
  structuredDataContext,
} from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { getBlogPost } from '@/services/blog.service';

type BlogPostPageProps = {
  params: Promise<{ slug: string }>;
};

/** The post's final SEO values from the API; shared as an article with its times and featured image. */
export async function generateMetadata({ params }: BlogPostPageProps): Promise<Metadata> {
  const post = await getBlogPost((await params).slug);
  if (post === null) {
    return {};
  }
  return pageMetadata(({ site }) => ({
    seo: post.seo,
    fallback: {
      title: siteTitle(post.title, site.siteName),
      description: post.excerpt,
      path: routes.blogPost(post.slug),
      imageUrl: post.featuredImageUrl,
      isIndexable: post.isIndexable,
    },
    article: { publishedTime: post.publishedAt, modifiedTime: post.updatedAt },
  }));
}

/**
 * `/blog/{slug}` (P4-FE-09): one published post. A draft, scheduled, unpublished or unknown post is a 404,
 * unless the path has a redirect (a changed slug) or upper case (P4-FE-06).
 */
export default async function BlogPostPage({ params }: BlogPostPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const [post, { origin, nonce }, adsConfig] = await Promise.all([
    getBlogPost(slug),
    structuredDataContext(),
    loadAdsConfig(),
  ]);
  if (post === null) {
    return redirectOrNotFound(routes.blogPost(slug));
  }
  const breadcrumb = postBreadcrumb(post);
  const pageUrl = canonicalUrl(origin, routes.blogPost(post.slug), post.seo.canonicalPath);

  return (
    <>
      <JsonLd
        nodes={[
          blogPostingJsonLd(post, pageUrl, origin),
          isStructuredDataOn(post.seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <BlogPostView
        post={post}
        breadcrumb={breadcrumb}
        adSlot={<AdSlot config={adsConfig} placement="blog_post_bottom" pageType="blog_post" />}
      />
    </>
  );
}
