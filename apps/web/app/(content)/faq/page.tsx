import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';

import { Breadcrumb, EmptyState, type BreadcrumbItem } from '@zappyo/ui';

import { ListBanner } from '@/features/catalog';
import { FaqGroups } from '@/features/faq';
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
import { routes } from '@/lib/routes';
import { listFaqGroups } from '@/services/faqs.service';

const FAQ_TITLE = 'Frequently asked questions';
const FAQ_DESCRIPTION = 'Answers about playing games on the site, your account and more.';

/** The `faq` fixed page's SEO values from the API. */
export function generateMetadata(): Promise<Metadata> {
  return staticRouteMetadata('faq', ({ site }) => ({
    title: siteTitle(FAQ_TITLE, site.siteName),
    description: FAQ_DESCRIPTION,
    path: routes.faq(),
  }));
}

/**
 * `/faq` (P4-FE-10): the site FAQ's visible groups and questions in the admins' order, with `FAQPage` and
 * `BreadcrumbList` JSON-LD unless the fixed page's SEO values turn them off.
 */
export default async function FaqPage(): Promise<JSX.Element> {
  const [groups, { staticRoutes }, { origin, nonce }] = await Promise.all([
    listFaqGroups('GLOBAL'),
    loadSiteSeo(),
    structuredDataContext(),
  ]);
  const seo = staticRoutes.faq ?? null;
  const breadcrumb: BreadcrumbItem[] = [{ label: 'Home', href: routes.home() }, { label: 'FAQ' }];
  const pageUrl = canonicalUrl(origin, routes.faq(), seo?.canonicalPath ?? null);

  return (
    <>
      <JsonLd
        nodes={[
          faqPageJsonLd(groups, seo),
          isStructuredDataOn(seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <div className="flex flex-col gap-5">
        <Breadcrumb items={breadcrumb} linkComponent={Link} />
        <ListBanner title={FAQ_TITLE} description={FAQ_DESCRIPTION} hue={null} />
        {groups.length === 0 ? (
          <EmptyState
            title="No questions yet"
            description="Answers to common questions will appear here."
          />
        ) : (
          <div className="max-w-180">
            <FaqGroups groups={groups} titleLevel="h2" />
          </div>
        )}
      </div>
    </>
  );
}
