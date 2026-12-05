import type { MetadataRoute } from 'next';

/** `robots.txt`: the admin panel is never crawled (kyp/adminpanel/security.md section 3). */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
