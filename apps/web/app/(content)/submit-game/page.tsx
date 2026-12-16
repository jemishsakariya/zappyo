import type { Metadata } from 'next';
import type { JSX } from 'react';

import type { BreadcrumbItem } from '@zappyo/ui';

import {
  breadcrumbJsonLd,
  canonicalUrl,
  faqPageJsonLd,
  isStructuredDataOn,
  JsonLd,
  loadSiteSeo,
  siteTitle,
  staticRouteMetadata,
  structuredDataContext,
} from '@/features/seo';
import {
  GUIDELINES_PAGE_SLUG,
  SUBMIT_GAME_DESCRIPTION,
  SUBMIT_GAME_TITLE,
  SubmitGamePage,
} from '@/features/submissions';
import { getConfig } from '@/lib/config';
import { routes } from '@/lib/routes';
import { listFaqGroups } from '@/services/faqs.service';
import { getPage } from '@/services/pages.service';
import { getSubmissionsConfig } from '@/services/submissions.service';

/** The `submit-game` fixed page's SEO values from the API, else its own title and description. */
export function generateMetadata(): Promise<Metadata> {
  return staticRouteMetadata('submit-game', ({ site }) => ({
    title: siteTitle(SUBMIT_GAME_TITLE, site.siteName),
    description: SUBMIT_GAME_DESCRIPTION,
    path: routes.submitGame(),
  }));
}

/**
 * `/submit-game` (P6-FE-01): the developer programme, the `submission-guidelines` page, the developer
 * FAQ and the form, or the closed notice (P6-FE-06). Indexable, with `BreadcrumbList` and `FAQPage`
 * JSON-LD unless the fixed page's SEO values turn them off.
 */
export default async function SubmitGameRoute(): Promise<JSX.Element> {
  const [config, guidelines, faqGroups, { staticRoutes }, { origin, nonce }] = await Promise.all([
    getSubmissionsConfig(),
    getPage(GUIDELINES_PAGE_SLUG),
    listFaqGroups('DEVELOPER'),
    loadSiteSeo(),
    structuredDataContext(),
  ]);
  const seo = staticRoutes['submit-game'] ?? null;
  const breadcrumb: BreadcrumbItem[] = [
    { label: 'Home', href: routes.home() },
    { label: SUBMIT_GAME_TITLE },
  ];
  const pageUrl = canonicalUrl(origin, routes.submitGame(), seo?.canonicalPath ?? null);

  return (
    <>
      <JsonLd
        nodes={[
          faqPageJsonLd(faqGroups, seo),
          isStructuredDataOn(seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <SubmitGamePage
        breadcrumb={breadcrumb}
        config={config}
        guidelines={guidelines}
        faqGroups={faqGroups}
        botCheckSiteKey={getConfig().botCheckSiteKey}
      />
    </>
  );
}
