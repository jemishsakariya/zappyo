import {
  buildUrlSetXml,
  crawlerFileResponse,
  crawlerFileUnavailable,
  findSitemapFile,
  loadSiteSeo,
} from '@/features/seo';
import { getSitemapIndex, getSitemapPage } from '@/services/sitemap.service';

/** Read per request through the tagged cache, never built once at `next build` (FE-0012). */
export const dynamic = 'force-dynamic';

type SitemapRouteContext = { params: Promise<{ name: string }> };

/** `GET /sitemaps/{name}.xml`: one child sitemap; a name the index does not list is a 404. */
export async function GET(_request: Request, { params }: SitemapRouteContext): Promise<Response> {
  const { name } = await params;
  try {
    const [index, { site }] = await Promise.all([getSitemapIndex(), loadSiteSeo()]);
    const file = findSitemapFile(index, name);
    if (file === null) {
      return new Response('Not found.\n', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    const page = await getSitemapPage(file.type, file.page);
    return crawlerFileResponse(
      buildUrlSetXml(page.data, site.origin),
      'application/xml; charset=utf-8',
    );
  } catch (error) {
    return crawlerFileUnavailable(`Sitemap ${name}`, error);
  }
}
