import type { Metadata } from 'next';
import type { JSX } from 'react';

import type { BreadcrumbItem } from '@zappyo/ui';

import { CONTACT_DESCRIPTION, CONTACT_TITLE, ContactPage } from '@/features/contact';
import {
  breadcrumbJsonLd,
  canonicalUrl,
  isStructuredDataOn,
  JsonLd,
  loadSiteSeo,
  siteTitle,
  staticRouteMetadata,
  structuredDataContext,
} from '@/features/seo';
import { getConfig } from '@/lib/config';
import { routes } from '@/lib/routes';
import { getContactConfig } from '@/services/contact.service';

/** The `contact-us` fixed page's SEO values from the API, else its own title and description. */
export function generateMetadata(): Promise<Metadata> {
  return staticRouteMetadata('contact-us', ({ site }) => ({
    title: siteTitle(CONTACT_TITLE, site.siteName),
    description: CONTACT_DESCRIPTION,
    path: routes.contactUs(),
  }));
}

/**
 * `/contact-us` (P6-FE-07): fixed text and the contact form, whose topics come from the `contact`
 * settings (`settings` tag). Indexable, with `BreadcrumbList` JSON-LD unless the fixed page's SEO values
 * turn it off.
 */
export default async function ContactUsPage(): Promise<JSX.Element> {
  const [{ inquiryTypes }, { staticRoutes }, { origin, nonce }] = await Promise.all([
    getContactConfig(),
    loadSiteSeo(),
    structuredDataContext(),
  ]);
  const seo = staticRoutes['contact-us'] ?? null;
  const breadcrumb: BreadcrumbItem[] = [
    { label: 'Home', href: routes.home() },
    { label: CONTACT_TITLE },
  ];
  const pageUrl = canonicalUrl(origin, routes.contactUs(), seo?.canonicalPath ?? null);

  return (
    <>
      <JsonLd
        nodes={[
          isStructuredDataOn(seo, 'BreadcrumbList')
            ? breadcrumbJsonLd(breadcrumb, origin, pageUrl)
            : null,
        ]}
        nonce={nonce}
      />
      <ContactPage
        breadcrumb={breadcrumb}
        inquiryTypes={inquiryTypes}
        botCheckSiteKey={getConfig().botCheckSiteKey}
      />
    </>
  );
}
