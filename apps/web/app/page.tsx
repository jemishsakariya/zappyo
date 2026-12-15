import type { Metadata } from 'next';
import type { JSX } from 'react';

import { HomepageSections } from '@/features/home';
import { robotsFor } from '@/lib/robots';
import { getHomepage } from '@/services/homepage.service';
import { getPublicSettings } from '@/services/settings.service';

/** The homepage's basic title and description; Phase 4 adds the full metadata from the SEO settings. */
export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicSettings();
  return {
    title: { absolute: `${settings.siteName}: ${settings.tagline}` },
    description: settings.tagline,
    robots: robotsFor({ index: true, follow: true }),
  };
}

/**
 * Home (P3-FE-04): the sections admins arrange, in their order. The page has one `h1`, the site's name and
 * tagline, for screen readers and search engines; the prototype shows no visible title above the hero.
 */
export default async function HomePage(): Promise<JSX.Element> {
  const [settings, sections] = await Promise.all([getPublicSettings(), getHomepage()]);

  return (
    <>
      <h1 className="sr-only">
        {settings.siteName}: {settings.tagline}
      </h1>
      <HomepageSections sections={sections} />
    </>
  );
}
