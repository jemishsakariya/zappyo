/**
 * The cookie policy (P8-BE-19). The names and lifetimes are the code's: the player session and voter
 * cookies (`apps/api/src/common/auth/session-cookie.ts`, sessions in `player-sessions.service.ts`), the
 * website's local storage keys (the `*-storage.ts` files of `apps/web/features`), Google Analytics after consent
 * (`apps/web/features/analytics/providers/google-analytics.ts`), browser error reports after consent
 * (FE-0032), Cookiebot as the consent tool (owner's answer 9, 2026-12-19). `policy-pages.test.ts` checks
 * the cookie names against the API's.
 */
import { OWNER } from './owner-placeholders.js';
import {
  heading,
  outsideLink,
  pageLink,
  paragraph,
  policyPage,
  subheading,
  table,
  type PolicyPage,
} from './policy-html.js';

/** The cookie names the code sets; `apps/api`'s `policy-pages.test.ts` compares them with the API's. */
const PLAYER_SESSION_COOKIE_NAME = '__Host-zappyo_session';
const RATING_VOTER_COOKIE_NAME = '__Host-zappyo_voter';

const COOKIE_COLUMNS = ['Name', 'Set by', 'What it is for', 'How long'];

const INTRODUCTION = [
  heading('What cookies are'),
  paragraph(
    'Cookies are small text files a website asks your browser to keep. Websites can also keep data in your ' +
      'browser’s storage (“local storage”). This policy explains which of these Zappyo uses, why, and how ' +
      `you choose. It adds to our ${pageLink('/privacy-policy', 'privacy policy')}.`,
  ),
  paragraph(
    'We keep this list short on purpose: anonymous play needs no cookie at all, and our own statistics ' +
      'store nothing on your device.',
  ),
];

const NECESSARY = [
  heading('Cookies the site needs'),
  paragraph(
    'These make features you ask for work, or protect the site. They do not need your consent, and they ' +
      'are never used for advertising.',
  ),
  table(COOKIE_COLUMNS, [
    [
      PLAYER_SESSION_COOKIE_NAME,
      'Zappyo',
      'Keeps you logged in to your player account. Set only when you log in.',
      'Up to 90 days; it ends sooner after 30 days without a visit, or when you log out',
    ],
    [
      RATING_VOTER_COOKIE_NAME,
      'Zappyo',
      'Lets a visitor without an account like or dislike a game once. Set only when you vote; it holds a ' +
        'random value, and we store only a scrambled code made from it.',
      '400 days',
    ],
    [
      'CookieConsent',
      'Zappyo, through Cookiebot',
      'Remembers your cookie choices so the banner does not ask again on every page.',
      '12 months',
    ],
    [
      '__cf_bm',
      'Cloudflare',
      'Our network provider may set it to tell people from automated traffic.',
      '30 minutes',
    ],
  ]),
  paragraph(
    'The bot check on our sign-up, contact, game report and game submission forms (Cloudflare Turnstile) ' +
      'runs in its own frame from Cloudflare’s address and may keep data there to do its check.',
  ),
];

const LOCAL_STORAGE = [
  heading('Data kept in your browser'),
  paragraph(
    'These stay on your device. We never receive them, and they are deleted when you clear your browser’s ' +
      'site data.',
  ),
  table(
    ['Name', 'What it is for'],
    [
      ['zappyo:theme:v1', 'Your choice of light or dark colours.'],
      ['zappyo:sidebar:v1', 'Whether the side menu is open or closed.'],
      ['zappyo:favorites:v1', 'Your favourite games, when you play without an account.'],
      [
        'zappyo:recently-played:v1',
        'Your recently played games, when you play without an account.',
      ],
    ],
  ),
  paragraph(
    'To count visitors, the page also makes a random id for each open tab. It lives only in the tab’s memory ' +
      'and disappears when the tab is closed; it is never written to a cookie or to storage.',
  ),
];

const WITH_CONSENT = [
  heading('Cookies and tools that need your consent'),
  paragraph('These run only after you allow statistics in the cookie banner:'),
  table(COOKIE_COLUMNS, [
    [
      '_ga, and _ga_ followed by our measurement id',
      'Google Analytics',
      'Tells apart visitors and their visits, so we can see how the site is used. Used only if we turn ' +
        'Google Analytics on.',
      '2 years',
    ],
  ]),
  paragraph(
    'With the same consent, your browser sends us error reports through Sentry when a page breaks. Sentry ' +
      'sets no cookie; what a report holds is described in our privacy policy.',
  ),
];

const ADVERTISING = [
  heading('Advertising cookies'),
  paragraph(
    'We show no ads today, so no advertising cookies are set. If we start showing ads, the ad providers we ' +
      'use will be listed here and in the cookie banner before they set any cookie, and where the law ' +
      'requires it they will do so only with your consent.',
  ),
];

const GAMES = [
  heading('Games'),
  paragraph(
    'Every game runs on its own web address, separate from ours, so it cannot read or change our cookies. ' +
      'A game may keep data in your browser for that address, for example to remember a level. A few games ' +
      'are shown from other websites; those sites may set their own cookies, under their own policies.',
  ),
];

const CHOICES = [
  heading('Your choices'),
  subheading('In our cookie banner'),
  paragraph(
    'When you first visit, the Cookiebot banner asks what you allow. You can change or withdraw your choice ' +
      'at any time with “Cookie settings” at the bottom of every page. Withdrawing stops these tools from then ' +
      'on; it does not undo what happened before.',
  ),
  subheading('In your browser'),
  paragraph(
    'Your browser can block or delete cookies and site data. If you block the cookies the site needs, you ' +
      'may not be able to log in or vote. Our statistics also respect “Do Not Track” and “Global Privacy ' +
      'Control”. Google offers a ' +
      `${outsideLink('https://tools.google.com/dlpage/gaoptout', 'browser add-on to opt out of Google Analytics')}.`,
  ),
  subheading('Staff'),
  paragraph(
    'Our staff use a separate admin website with its own sign-in cookie. Players never receive it.',
  ),
];

const CHANGES_AND_CONTACT = [
  heading('Changes and questions'),
  paragraph(
    'We update this policy whenever we add or remove a cookie; the date at the top shows the latest version. ' +
      `Questions: ${OWNER.contactEmail} or the ${pageLink('/contact-us', 'contact form')}.`,
  ),
];

/** `/cookie-policy`. */
export const COOKIE_POLICY: PolicyPage = policyPage('cookie-policy', 'Cookie policy', true, [
  ...INTRODUCTION,
  ...NECESSARY,
  ...LOCAL_STORAGE,
  ...WITH_CONSENT,
  ...ADVERTISING,
  ...GAMES,
  ...CHOICES,
  ...CHANGES_AND_CONTACT,
]);
