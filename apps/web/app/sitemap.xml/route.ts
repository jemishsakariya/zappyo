import {
  buildSitemapIndexXml,
  crawlerFileResponse,
  crawlerFileUnavailable,
  loadSiteSeo,
  sitemapFiles,
} from '@/features/seo';
import { getSitemapIndex } from '@/services/sitemap.service';

/** Read per request through the tagged cache, never built once at `next build` (FE-0012). */
export const dynamic = 'force-dynamic';

/** `GET /sitemap.xml`: the sitemap index, listing every child file that has URLs. */
export async function GET(): Promise<Response> {
  try {
    const [index, { site }] = await Promise.all([getSitemapIndex(), loadSiteSeo()]);
    return crawlerFileResponse(
      buildSitemapIndexXml(sitemapFiles(index), site.origin),
      'application/xml; charset=utf-8',
    );
  } catch (error) {
    return crawlerFileUnavailable('Sitemap index', error);
  }
}
