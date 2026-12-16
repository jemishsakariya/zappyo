import type { RobotsRules } from '@zappyo/validation';

/**
 * `robots.txt` (kyp/frontend/seo.md section 5). In production: allow everything except the API's
 * `Disallow` paths (the fixed list, then the admin's own) and link the sitemap index. Anywhere else:
 * disallow everything, as every page is also `noindex` there.
 */
export function buildRobotsTxt(rules: RobotsRules, origin: string, allowIndexing: boolean): string {
  if (!allowIndexing) {
    return 'User-agent: *\nDisallow: /\n';
  }
  const lines = [
    'User-agent: *',
    'Allow: /',
    ...rules.disallow.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${origin}${rules.sitemapPath}`,
  ];
  return `${lines.join('\n')}\n`;
}
