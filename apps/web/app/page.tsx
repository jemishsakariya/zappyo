import type { Metadata } from 'next';
import type { JSX } from 'react';

import { HomepageSections } from '@/features/home';
import { staticRouteMetadata } from '@/features/seo';
import { loadAdsConfig } from '@/lib/ads-config';
import { routes } from '@/lib/routes';
import { getHomepage } from '@/services/homepage.service';
import { getPublicSettings } from '@/services/settings.service';

/** The SEO settings' values for the home page, else `{siteName}: {tagline}` and the tagline. */
export function generateMetadata(): Promise<Metadata> {
  return staticRouteMetadata('home', ({ site, tagline }) => ({
    title: `${site.siteName}: ${tagline}`,
    description: tagline,
    path: routes.home(),
  }));
}

/**
 * Home (P3-FE-04): the sections admins arrange, in their order. The page has one `h1`, the site's name and
 * tagline, for screen readers and search engines; the prototype shows no visible title above the hero.
 * The "Make games?" block shows only while developer submissions are open (P6-FE-06).
 */
export default async function HomePage(): Promise<JSX.Element> {
  const [settings, sections, adsConfig] = await Promise.all([
    getPublicSettings(),
    getHomepage(),
    loadAdsConfig(),
  ]);

  return (
    <>
      <h1 className="sr-only">
        {settings.siteName}: {settings.tagline}
      </h1>
      <HomepageSections
        sections={sections}
        adsConfig={adsConfig}
        submissionsOpen={settings.submissionsOpen}
      />
    </>
  );
}
