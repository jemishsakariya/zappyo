import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import {
  DEVELOPER_TERMS_PAGE_SLUG,
  type PublicFaqGroup,
  type PublicPage,
  type SubmissionsConfig,
} from '@zappyo/validation';
import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { RichText } from '@/components/rich-text';
import { FaqGroups } from '@/features/faq';
import { routes } from '@/lib/routes';

import { formatFileSize, imageTypesText } from '../lib/file-checks';
import { GAME_TYPE_NAMES } from '../lib/submission-labels';
import { SubmissionsClosedNotice } from './submissions-closed-notice';
import { SubmitGameFlow } from './submit-game-flow';

export const SUBMIT_GAME_TITLE = 'Submit your game';
export const SUBMIT_GAME_DESCRIPTION =
  'Publish your HTML5 or WebGL game for players on desktop, tablet and phone: what we accept, how the review works and the form to send it.';

/** The CMS page with the submission guidelines (decision 0028 section 3). */
export const GUIDELINES_PAGE_SLUG = 'submission-guidelines';

export type SubmitGamePageProps = {
  breadcrumb: readonly BreadcrumbItem[];
  config: SubmissionsConfig;
  /** The published `submission-guidelines` page, or `null` while it is not published. */
  guidelines: PublicPage | null;
  /** The developer FAQ (`DEVELOPER` scope), visible groups only. */
  faqGroups: readonly PublicFaqGroup[];
  botCheckSiteKey: string;
};

/** One block of the programme's explanation. */
function InfoCard({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-3xl bg-surf p-6 text-body text-mute"
    >
      <h2 id={id} className="text-title-card text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function BulletList({ items }: { items: readonly string[] }): JSX.Element {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** What the programme is: fixed text, with the technologies and limits from the settings. */
function ProgrammeInfo({ config }: { config: SubmissionsConfig }): JSX.Element {
  const images = imageTypesText(config.imageMimeTypes);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-5">
      <InfoCard id="submit-why" title="Why publish with us">
        <BulletList
          items={[
            'Players find your game in our catalogue, categories and search, on every device.',
            'Your game runs in the browser: nothing for players to download or install.',
            'We name you as the developer on your game’s page.',
            'Our team checks every game, so players trust what they find.',
          ]}
        />
      </InfoCard>
      <InfoCard id="submit-technologies" title="Supported game technologies">
        <p>We accept web games made with:</p>
        <BulletList items={config.allowedGameTypes.map((type) => GAME_TYPE_NAMES[type])} />
      </InfoCard>
      <InfoCard id="submit-requirements" title="Submission requirements">
        <BulletList
          items={[
            `The game’s web build as one .zip file, up to ${formatFileSize(config.maxZipBytes)}, with its start page (usually index.html) inside. A game on your own website sends its https:// address instead.`,
            `An icon: a square ${images} image, up to ${formatFileSize(config.maxImageBytes)}.`,
            `Up to ${String(config.maxScreenshots)} screenshots (optional), ${images}, each up to ${formatFileSize(config.maxImageBytes)}.`,
            'A short description, the devices it runs on and how to play.',
          ]}
        />
      </InfoCard>
      <InfoCard id="submit-technical" title="Technical requirements">
        <BulletList
          items={[
            'It runs in a current browser without plugins, from its own files only or from your https:// site.',
            'It loads in a frame and works without pop-ups, downloads or a login.',
            'It works with the devices you choose: keyboard and mouse, or touch on phones and tablets.',
            'No malware, tracking without consent or links that leave the game unasked.',
          ]}
        />
      </InfoCard>
      <InfoCard id="submit-review" title="How the review works">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5">
          <li>Send the form, then add your files.</li>
          <li>Confirm your email with the link we send you.</li>
          <li>We check every file for safety.</li>
          <li>Our team plays your game and approves it, asks for changes, or explains why not.</li>
          <li>An approved game is prepared and published on the site.</li>
        </ol>
        <p>We email you at every step, with a link to follow your submission.</p>
      </InfoCard>
      <InfoCard id="submit-rights" title="Intellectual property">
        <p>
          Send only games you made or have the right to distribute. Music, art, fonts and code from
          others need a licence that allows it. We remove games that break someone’s rights.
        </p>
      </InfoCard>
      <InfoCard id="submit-ads" title="Ads and money">
        <p>
          Games on the site are free to play, and the site shows ads around them. Tell us about any
          ads or third-party SDKs already in your game, so the review can take them into account.
        </p>
      </InfoCard>
      <InfoCard id="submit-contact" title="Questions?">
        <p>
          Write to us through the <Link href={routes.contactUs()}>contact form</Link> and choose the
          topic that fits. We answer by email.
        </p>
      </InfoCard>
    </div>
  );
}

/** Where the form goes: the form, or the notice that says why it is closed. */
function FormSection({
  config,
  botCheckSiteKey,
}: Pick<SubmitGamePageProps, 'config' | 'botCheckSiteKey'>): JSX.Element {
  const { closedReason, termsVersion } = config;
  let body: JSX.Element;
  if (closedReason !== null) {
    body = <SubmissionsClosedNotice reason={closedReason} />;
  } else if (termsVersion === null) {
    // Open without a terms version cannot happen (the API closes submissions then): say closed.
    body = <SubmissionsClosedNotice reason="TERMS_NOT_PUBLISHED" />;
  } else {
    body = (
      <SubmitGameFlow
        allowedGameTypes={config.allowedGameTypes}
        termsVersion={termsVersion}
        termsHref={routes.cmsPage(DEVELOPER_TERMS_PAGE_SLUG)}
        limits={config}
        botCheckSiteKey={botCheckSiteKey}
      />
    );
  }
  return (
    <section
      id="submission-form"
      aria-labelledby="submission-form-title"
      className="flex scroll-mt-24 flex-col gap-5 rounded-3xl bg-surf p-6 tablet:p-8"
    >
      <h2 id="submission-form-title" className="text-title-section">
        Send us your game
      </h2>
      {body}
    </section>
  );
}

/**
 * `/submit-game` (P6-FE-01): the developer programme explained (fixed text, with the technologies and file
 * limits from the `submissions` settings), the `submission-guidelines` page's text once published, the
 * developer FAQ, and the form (or the closed notice, P6-FE-06). Server-rendered: everything but the form
 * reads without JavaScript.
 */
export function SubmitGamePage({
  breadcrumb,
  config,
  guidelines,
  faqGroups,
  botCheckSiteKey,
}: SubmitGamePageProps): JSX.Element {
  return (
    <article className="flex flex-col gap-8 pb-6">
      <div className="flex flex-col gap-5">
        <Breadcrumb items={breadcrumb} linkComponent={Link} />
        <header className="flex max-w-180 flex-col gap-3">
          <h1 className="text-display-list">{SUBMIT_GAME_TITLE}</h1>
          <p className="text-body-lg text-mute">
            Made a game that runs in the browser? Send it to us. If it is a good fit, we publish it
            for players on desktop, tablet and phone.
          </p>
          {config.isOpen ? (
            <p>
              <a href="#submission-form">Go to the form</a>
            </p>
          ) : null}
        </header>
      </div>
      <ProgrammeInfo config={config} />
      {guidelines === null ? null : (
        <section aria-labelledby="submit-guidelines" className="flex flex-col gap-3">
          <h2 id="submit-guidelines" className="text-title-section">
            {guidelines.title}
          </h2>
          <RichText html={guidelines.contentHtml} />
        </section>
      )}
      {faqGroups.length === 0 ? null : (
        <section aria-labelledby="submit-faq" className="flex max-w-180 flex-col gap-4">
          <h2 id="submit-faq" className="text-title-section">
            Developer questions
          </h2>
          <FaqGroups groups={faqGroups} titleLevel="h3" showTitles={faqGroups.length > 1} />
        </section>
      )}
      <FormSection config={config} botCheckSiteKey={botCheckSiteKey} />
    </article>
  );
}
