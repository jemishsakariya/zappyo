import { buildWebManifest, loadSiteSeo } from '@/features/seo';

/** Built per request from the settings (the site name), like every page (FE-0012). */
export const dynamic = 'force-dynamic';

/** `GET /manifest.webmanifest`: the site's name and app icons. */
export async function GET(): Promise<Response> {
  const { siteMetadata, tagline } = await loadSiteSeo();
  return new Response(JSON.stringify(buildWebManifest(siteMetadata.siteName, tagline)), {
    headers: {
      'content-type': 'application/manifest+json; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
