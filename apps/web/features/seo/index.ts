/**
 * SEO for the public pages (kyp/frontend/seo.md): metadata builders. Server-only: the loader reads the
 * settings through the services.
 */
export { loadSiteSeo, type LoadedSiteSeo } from './lib/load-site-seo';
export {
  buildPageMetadata,
  canonicalUrl,
  DEFAULT_SOCIAL_IMAGE,
  type PageFallback,
  type PageMetadataInput,
  type SiteSeo,
  type SocialImage,
} from './lib/page-metadata';
export {
  pageMetadata,
  siteTitle,
  staticRouteMetadata,
  unindexedPageMetadata,
} from './lib/route-metadata';
export {
  cutDescription,
  DESCRIPTION_MAX_LENGTH,
  pageDescription,
  pageSuffix,
  withPageSuffix,
} from './lib/seo-text';
export {
  BUILT_IN_ICONS,
  buildSiteMetadata,
  MANIFEST_PATH,
  SITE_LOCALE,
  siteSeoOf,
  type SiteMetadataInput,
} from './lib/site-metadata';
export { buildWebManifest, THEME_COLOR } from './lib/web-manifest';
