import type { ContactInquiryType } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { Breadcrumb, EmptyState, type BreadcrumbItem } from '@zappyo/ui';

import { routes } from '@/lib/routes';

import { ContactForm } from './contact-form';

export const CONTACT_TITLE = 'Contact us';
export const CONTACT_DESCRIPTION =
  'Questions, ideas, partnerships or a problem with the site: write to the Zappyo team.';

export type ContactPageProps = {
  breadcrumb: readonly BreadcrumbItem[];
  inquiryTypes: readonly ContactInquiryType[];
  botCheckSiteKey: string;
};

/** The notes beside the form: where some messages are better sent, and what happens next. */
function BeforeYouWrite(): JSX.Element {
  return (
    <aside aria-labelledby="contact-notes" className="flex flex-col gap-3 text-body text-mute">
      <h2 id="contact-notes" className="text-title-small text-ink">
        Before you write
      </h2>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li>
          A game does not load or work? Use <strong className="text-ink">Report a problem</strong>{' '}
          on the game’s page: your report reaches us with the game attached.
        </li>
        <li>
          Many questions have an answer in the <Link href={routes.faq()}>FAQ</Link>.
        </li>
        <li>We read every message and answer by email, usually within a few working days.</li>
        <li>We never ask for a password. Do not send one.</li>
      </ul>
    </aside>
  );
}

/**
 * `/contact-us` (P6-FE-07): the breadcrumb, the page's fixed text (decision 0028 section 3: no CMS page is
 * read) and the contact form with the topics from the settings.
 */
export function ContactPage({
  breadcrumb,
  inquiryTypes,
  botCheckSiteKey,
}: ContactPageProps): JSX.Element {
  return (
    <article className="flex flex-col gap-5 pb-6">
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <header className="flex max-w-180 flex-col gap-2">
        <h1 className="text-display-list">{CONTACT_TITLE}</h1>
        <p className="text-body-lg text-mute">{CONTACT_DESCRIPTION}</p>
      </header>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-start gap-8">
        <section
          aria-labelledby="contact-form-title"
          className="flex flex-col gap-5 rounded-3xl bg-surf p-6 tablet:p-8"
        >
          <h2 id="contact-form-title" className="text-title-section">
            Send us a message
          </h2>
          {inquiryTypes.length === 0 ? (
            <EmptyState
              title="The form is closed for now"
              description="Messages cannot be sent at the moment. Please come back later."
            />
          ) : (
            <ContactForm inquiryTypes={inquiryTypes} botCheckSiteKey={botCheckSiteKey} />
          )}
        </section>
        <BeforeYouWrite />
      </div>
    </article>
  );
}
