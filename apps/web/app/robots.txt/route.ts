import {
  buildRobotsTxt,
  crawlerFileResponse,
  crawlerFileUnavailable,
  loadSiteSeo,
} from '@/features/seo';
import { getConfig } from '@/lib/config';
import { getRobotsRules } from '@/services/sitemap.service';

/** Read per request through the tagged cache, never built once at `next build` (FE-0012). */
export const dynamic = 'force-dynamic';

/**
 * `GET /robots.txt`, from the SEO settings (the API's `Disallow` list) and the canonical origin. A route
 * handler rather than `app/robots.ts`, so it can answer `503` when the data cannot be read.
 */
export async function GET(): Promise<Response> {
  try {
    const [rules, { site }] = await Promise.all([getRobotsRules(), loadSiteSeo()]);
    return crawlerFileResponse(
      buildRobotsTxt(rules, site.origin, getConfig().allowIndexing),
      'text/plain; charset=utf-8',
    );
  } catch (error) {
    return crawlerFileUnavailable('robots.txt', error);
  }
}
