import { crawlerFileResponse, crawlerFileUnavailable } from '@/features/seo';
import { getAdsTxt } from '@/services/ads.service';

/** Read per request through the tagged cache (`ads` tag), never built once at `next build` (FE-0012). */
export const dynamic = 'force-dynamic';

/**
 * `GET /ads.txt` (P5-FE-12): the file the admins saved, as plain text. `404` while nothing is saved, so no
 * empty file claims the site has no sellers; `503` when the API cannot be read, so crawlers come back.
 */
export async function GET(): Promise<Response> {
  try {
    const body = await getAdsTxt();
    if (body === null) {
      return new Response('Not found.\n', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    return crawlerFileResponse(body, 'text/plain; charset=utf-8');
  } catch (error) {
    return crawlerFileUnavailable('ads.txt', error);
  }
}
