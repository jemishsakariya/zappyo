import type { Metadata } from 'next';

import type { PublicSeo } from '@zappyo/validation';

import { robotsFor } from '@/lib/robots';

import { pageDescription, withPageSuffix } from './seo-text';

/** The site-wide facts every page's metadata needs (from `loadSiteSeo`). */
export interface SiteSeo {
  readonly siteName: string;
  /** The canonical origin: the SEO setting, else the website's own address. No trailing slash. */
  readonly origin: string;
  /** The image shared when a page has none: the SEO setting's, else the team-made default. */
  readonly defaultSocialImage: SocialImage;
  /** The `og:locale` of every page. */
  readonly locale: string;
}

export interface SocialImage {
  readonly url: string;
  readonly width?: number;
  readonly height?: number;
}

/** The team-made sharing image in `public/` (ui-ux-design-system.md, "Logo"), 1200×630. */
export const DEFAULT_SOCIAL_IMAGE: SocialImage = {
  url: '/social-default.png',
  width: 1200,
  height: 630,
};

/** What a page knows about itself, used where the API's `seo` block is missing (an old cached answer). */
export interface PageFallback {
  /** The whole `<title>`, as the site's title pattern builds it. */
  readonly title: string;
  readonly description: string;
  /** The page's own clean path (`/category/racing`): its canonical unless an admin set another. */
  readonly path: string;
  /** The page's own image (a game's thumbnail), shared when the API gives none. */
  readonly imageUrl?: string | null;
  /** The page's own index switch, when the API gives no `seo`. Default `true`. */
  readonly isIndexable?: boolean;
}

export interface PageMetadataInput {
  /** The API's final values for the page, or `null`. They win over the fallback. */
  readonly seo: PublicSeo | null;
  readonly fallback: PageFallback;
  /** The list page shown (`?page=`); page 2 and later get the page suffix and their own canonical. */
  readonly page?: number;
  /**
   * The website's own rule for the page (search, personal pages): it can only take indexing away. Outside
   * production every page is `noindex, nofollow` anyway (`robotsFor`).
   */
  readonly robots?: { readonly index: boolean; readonly follow: boolean };
  /** `false` for pages that need no canonical (`/search`, the 404). */
  readonly canonical?: boolean;
  /** Blog posts are articles, with their times. */
  readonly article?: { readonly publishedTime: string; readonly modifiedTime: string };
  /** Alternate-language addresses (`hreflang` → path), unused until a second language exists. */
  readonly languages?: Readonly<Record<string, string>>;
}

/**
 * The canonical address of a page (kyp/frontend/seo.md section 3): the admin's canonical path when one is
 * set, else the page's own path; page 2 and later of its own path keep `?page=n`. Sort and every other
 * parameter are never part of it.
 */
export function canonicalUrl(
  origin: string,
  ownPath: string,
  canonicalPath: string | null,
  page = 1,
): string {
  const path = canonicalPath ?? ownPath;
  const keepsPage = path === ownPath && page > 1;
  return `${origin}${path}${keepsPage ? `?page=${String(page)}` : ''}`;
}

/** An absolute address: site paths get the canonical origin in front, full addresses stay. */
function absolute(origin: string, url: string): string {
  return url.startsWith('/') ? `${origin}${url}` : url;
}

/**
 * The Next.js metadata of one page from three sources in order (seo.md section 2): the API's final `seo`
 * values (which already hold the admin's override, else the item's own text, else the site defaults), else
 * the page's own fallback. Adds the page suffix, the canonical, the robots rule, Open Graph and the
 * Twitter card. The title is absolute: the API's title already has the site's pattern applied.
 */
export function buildPageMetadata(input: PageMetadataInput, site: SiteSeo): Metadata {
  const { seo, fallback } = input;
  const page = input.page ?? 1;
  const baseTitle = seo?.title ?? fallback.title;
  const baseDescription = seo?.description ?? fallback.description;
  const title = withPageSuffix(baseTitle, page);
  const description = pageDescription(baseDescription, page);
  const socialTitle = withPageSuffix(seo?.ogTitle ?? baseTitle, page);
  const socialDescription = pageDescription(seo?.ogDescription ?? baseDescription, page);
  const canonical =
    input.canonical === false
      ? null
      : canonicalUrl(site.origin, fallback.path, seo?.canonicalPath ?? null, page);
  const ownImage = seo?.ogImageUrl ?? fallback.imageUrl ?? null;
  const image: SocialImage =
    ownImage === null
      ? { ...site.defaultSocialImage, url: absolute(site.origin, site.defaultSocialImage.url) }
      : { url: absolute(site.origin, ownImage) };
  const indexable = seo?.isIndexable ?? fallback.isIndexable ?? true;
  const wish = input.robots ?? { index: true, follow: true };

  return {
    title: { absolute: title },
    description,
    robots: robotsFor({ index: indexable && wish.index, follow: wish.follow }),
    ...(canonical === null
      ? {}
      : {
          alternates: {
            canonical,
            ...(input.languages === undefined ? {} : { languages: { ...input.languages } }),
          },
        }),
    openGraph: {
      title: socialTitle,
      description: socialDescription,
      siteName: site.siteName,
      locale: site.locale,
      images: [image],
      ...(canonical === null ? {} : { url: canonical }),
      ...(input.article === undefined
        ? { type: 'website' }
        : {
            type: 'article',
            publishedTime: input.article.publishedTime,
            modifiedTime: input.article.modifiedTime,
          }),
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description: socialDescription,
      images: [image.url],
    },
  };
}
