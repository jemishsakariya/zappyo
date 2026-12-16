/**
 * SEO for the public pages (kyp/frontend/seo.md): metadata builders and structured data (JSON-LD). Server-only: the loader reads the
 * settings through the services.
 */
export { crawlerFileResponse, crawlerFileUnavailable } from './lib/crawler-responses';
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
  staticRouteSeo,
  unindexedPageMetadata,
} from './lib/route-metadata';
export { redirectOrNotFound, stepForMissingPath, type MissingPathStep } from './lib/redirects';
export { buildRobotsTxt } from './lib/robots-txt';
export {
  buildSitemapIndexXml,
  buildUrlSetXml,
  escapeXml,
  findSitemapFile,
  SITEMAP_FILES_PATH,
  sitemapFiles,
  type SitemapFileRef,
} from './lib/sitemap-xml';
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
export { blogPostingJsonLd } from './json-ld/blog-posting-json-ld';
export { breadcrumbJsonLd, pageBreadcrumbJsonLd } from './json-ld/breadcrumb-json-ld';
export { faqAnswerText, faqPageJsonLd } from './json-ld/faq-page-json-ld';
export { JsonLd, type JsonLdProps } from './json-ld/json-ld';
export { serializeJsonLd } from './json-ld/serialize-json-ld';
export {
  organizationId,
  organizationJsonLd,
  webSiteId,
  webSiteJsonLd,
  type SiteFacts,
} from './json-ld/site-json-ld';
export {
  structuredDataContext,
  type StructuredDataContext,
} from './json-ld/structured-data-context';
export { isStructuredDataOn } from './json-ld/structured-data-switches';
export { SCHEMA_CONTEXT, type JsonLdNode, type JsonLdValue } from './json-ld/types';
export { videoGameJsonLd } from './json-ld/video-game-json-ld';
