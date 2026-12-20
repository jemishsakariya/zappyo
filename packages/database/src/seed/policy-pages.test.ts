/**
 * The seeded policy pages' texts (P8-BE-19): each page has the sections written for it, no page still says
 * it is starter text, the only blanks are the owner placeholders, and the pages with legal weight wait for
 * the lawyer (kyp/security.md section 6). The sanitiser and the cookie names are checked in `apps/api`
 * (`src/modules/pages/policy-pages.test.ts`), where they live.
 */
import { describe, expect, it } from 'vitest';

import { POLICY_PAGES, type PolicyPage } from './policy-pages.js';
import { OWNER_PLACEHOLDERS } from './policy-texts/owner-placeholders.js';

const EXPECTED_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  'about-us': ['Who we are', 'How we choose games', 'Safe by design', 'For developers', 'Contact'],
  'privacy-policy': [
    'Who we are',
    'The short version',
    'What we collect and why',
    'Our legal reasons',
    'Who we share data with',
    'Advertising',
    'Data sent to other countries',
    'How long we keep data',
    'How we protect data',
    'Your rights',
    'Children',
    'Games and links from other websites',
    'Changes to this policy',
    'Contact',
  ],
  'terms-and-conditions': [
    'About these terms',
    'Who can use Zappyo',
    'Your player account',
    'Playing games',
    'What you must not do',
    'Who owns what',
    'Reporting problems and copyright',
    'Ending or limiting your use',
    'Our responsibility to you',
    'Changes to these terms',
    'Law and disputes',
    'Other terms',
    'Contact',
  ],
  'cookie-policy': [
    'What cookies are',
    'Cookies the site needs',
    'Data kept in your browser',
    'Cookies and tools that need your consent',
    'Advertising cookies',
    'Games',
    'Your choices',
    'Changes and questions',
  ],
  disclaimer: [
    'Games are provided as they are',
    'Games by other developers',
    'Health warning',
    'Information on the site',
    'Links to other websites',
    'More',
  ],
  'developer-terms': [
    'About these terms',
    'Your game and your promises',
    'What you allow us to do',
    'Review and publication',
    'Money',
    'Updates and removal',
    'Your information',
    'Responsibility',
    'Ending these terms',
    'Changes to these terms',
    'Law and contact',
  ],
  'submission-guidelines': [
    'Who can submit',
    'What we accept',
    'Content rules',
    'Ads and outside services',
    'What happens after you submit',
    'Tips for a quick review',
  ],
  'copyright-and-takedown': [
    'Our approach',
    'How to send a notice',
    'What we do',
    'If your game was taken down',
    'Repeat infringers and false notices',
  ],
  'advertising-policy': [
    'Ads on Zappyo today',
    'Where ads may appear',
    'Your consent and your privacy',
    'Who provides the ads',
    'Rules for ads',
    'Report an ad',
    'Advertise with us',
  ],
  'community-guidelines': [
    'Why we have guidelines',
    'For players',
    'For developers',
    'What happens when the rules are broken',
    'See something wrong?',
  ],
  'content-reporting-policy': [
    'What you can report',
    'How to report',
    'What happens next',
    'Asking us to look again',
    'Misuse of reports',
    'Your data',
  ],
};

const LEGAL_REVIEW_SLUGS = [
  'cookie-policy',
  'copyright-and-takedown',
  'developer-terms',
  'privacy-policy',
  'submission-guidelines',
  'terms-and-conditions',
];

function sectionsOf(page: PolicyPage): string[] {
  return [...page.contentHtml.matchAll(/<h2>(.*?)<\/h2>/g)].map((match) => match[1] ?? '');
}

function bracketedTextsOf(page: PolicyPage): string[] {
  return [...page.contentHtml.matchAll(/\[[^\]]*\]/g)].map((match) => match[0]);
}

describe('the policy page texts', () => {
  it('cover every page of the spec, once each, in the admin list order', () => {
    expect(POLICY_PAGES.map((page) => page.slug)).toEqual(Object.keys(EXPECTED_SECTIONS));
  });

  it.each(POLICY_PAGES)('$slug has the sections written for it', (page) => {
    expect(sectionsOf(page)).toEqual(EXPECTED_SECTIONS[page.slug]);
  });

  it.each(POLICY_PAGES)(
    '$slug is complete: no starter note and no instructions to the writer',
    (page) => {
      expect(page.contentHtml).not.toMatch(/starter text/i);
      // The starter paragraphs told the writer what to put there ("Describe the data…", "Set out the rules…").
      expect(page.contentHtml).not.toMatch(/<p>(Describe|Explain|Set out|List the|Say how) /);
      expect(page.contentHtml).not.toMatch(/TODO|lorem/i);
    },
  );

  it.each(POLICY_PAGES)('$slug leaves blanks only as known owner placeholders', (page) => {
    for (const bracketed of bracketedTextsOf(page)) {
      expect(bracketed).toMatch(/^\[OWNER: [^\]]+\]$/);
      expect(OWNER_PLACEHOLDERS).toContain(bracketed);
    }
    expect(page.contentHtml.match(/OWNER/g)?.length ?? 0).toBe(bracketedTextsOf(page).length);
  });

  it('use every owner placeholder somewhere, so the list stays the real list', () => {
    const used = new Set(POLICY_PAGES.flatMap(bracketedTextsOf));
    expect([...used].toSorted()).toEqual([...OWNER_PLACEHOLDERS].toSorted());
  });

  it('keep the six pages with legal weight marked for the lawyer', () => {
    const flagged = POLICY_PAGES.filter((page) => page.needsLegalReview).map((page) => page.slug);
    expect(flagged.toSorted()).toEqual(LEGAL_REVIEW_SLUGS);
  });

  it('link only to pages and routes that exist', () => {
    const slugs = new Set(POLICY_PAGES.map((page) => `/${page.slug}`));
    const routes = new Set(['/contact-us', '/submit-game']);
    for (const page of POLICY_PAGES) {
      for (const [, path] of page.contentHtml.matchAll(/href="(\/[^"]*)"/g)) {
        expect(slugs.has(path ?? '') || routes.has(path ?? ''), `${page.slug} links ${path}`).toBe(
          true,
        );
      }
    }
  });

  it('say there are no ads today and name the consent tool, email and error tracking services in use', () => {
    const privacy = POLICY_PAGES.find((page) => page.slug === 'privacy-policy')?.contentHtml ?? '';
    expect(privacy).toContain('We show no ads today');
    for (const service of ['Cookiebot', 'Gmail', 'Cloudflare', 'Turnstile', 'Sentry']) {
      expect(privacy).toContain(service);
    }
  });
});
