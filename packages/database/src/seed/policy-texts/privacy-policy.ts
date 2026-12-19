/**
 * The privacy policy (P8-BE-19). Every statement follows the code: kyp/backend/analytics.md section 4 (no
 * raw IP addresses, the per-tab id, 90 days of raw events), kyp/backend/database-design.md section 14
 * (retention), decision BE-0024 (account deletion), FE-0032 (browser error reports after consent) and the
 * owner's answers of 2026-12-19 (Cookiebot, Gmail, Cloudflare, Sentry, no ads at launch).
 */
import { OWNER } from './owner-placeholders.js';
import {
  heading,
  list,
  outsideLink,
  pageLink,
  paragraph,
  policyPage,
  subheading,
  table,
  type PolicyPage,
} from './policy-html.js';

const WHO_WE_ARE = [
  heading('Who we are'),
  paragraph(
    `Zappyo is a free website of browser games. It is run by ${OWNER.legalName}, ${OWNER.postalAddress}, ` +
      `${OWNER.country} (“Zappyo”, “we”, “us”). We decide how and why your personal data is used, so we ` +
      'are responsible for it (the “controller” under data protection law).',
  ),
  paragraph(
    `You can reach us about privacy at ${OWNER.contactEmail} or through our ` +
      `${pageLink('/contact-us', 'contact form')} (choose “Privacy”). Our representative in the European ` +
      `Union and the United Kingdom: ${OWNER.representative}.`,
  ),
];

const SHORT_VERSION = [
  heading('The short version'),
  list([
    'You can play every game without an account and without telling us who you are.',
    'We collect as little as we can, and we never sell your personal data.',
    'We never store your IP address as it is. Where we need to recognise repeated misuse, we keep a ' +
      'scrambled code made from it with a secret key, which cannot be turned back into the address.',
    'We show no ads today. If that changes, we will update this policy and ask for your consent where the ' +
      'law requires it before any ad partner may use cookies.',
    'Google Analytics and our error reports from your browser run only if you agree in the cookie banner.',
    'If you have an account, you can delete it and its data yourself at any time.',
  ]),
];

const BROWSING = [
  subheading('When you visit and play'),
  paragraph(
    'To count what is played and to rank popular and trending games, the site sends us events such as a ' +
      'page view, a press of Play, a game that loaded or failed to load, how long a game was played, a ' +
      'search (the words only), a favourite and a like. With each event we record:',
  ),
  list([
    'the kind of device (computer, phone or tablet), worked out from your browser’s description of itself;',
    'your country, from a code our network provider Cloudflare adds (never your city or location);',
    'how you arrived: directly, from a search engine, social media, another website or a campaign link. ' +
      'We work this out from the site that sent you and any campaign label in the first address you opened, ' +
      'and keep only the kind of source;',
    'a visitor code that changes every day. Your browser makes a random id for each open tab and keeps it ' +
      'in memory only (no cookie, nothing saved on your device). We scramble it with a secret that is ' +
      'replaced every day and destroyed after two days, so we can estimate visitors for one day but cannot ' +
      'follow anyone from one day to the next. The tab id itself is never stored.',
  ]),
  paragraph(
    'If your browser sends “Do Not Track” or “Global Privacy Control”, it sends no tab id at all: we still ' +
      'count the event, but not as a visitor. These events are never linked to a player account. Searches that look like an email address or a long number are ' +
      'not kept. These events are kept for 90 days and then deleted; what we keep after that are daily ' +
      'totals that say nothing about any one person.',
  ),
];

const ACCOUNTS = [
  subheading('If you create a player account'),
  paragraph(
    'An account keeps your favourites, recently played games, likes and game saves on every device. We ' +
      'keep your email address, the display name you choose, your password (only as a one-way hash, never ' +
      'the password itself), whether you confirmed your email, your settings (such as the colour theme), ' +
      'when you last logged in, and for each sign-in session the browser’s description of itself and when ' +
      'it was last used. We also keep the games you favourite, like or dislike, the games you played (when ' +
      'and how often) and the progress a game saves for you, where the game offers it.',
  ),
  paragraph(
    'Your display name is shown only to you. We use your email address to confirm it, to let you reset ' +
      'your password, and for messages about your account. We do not send marketing emails.',
  ),
];

const VISITORS_WITHOUT_ACCOUNT = [
  subheading('Without an account'),
  paragraph(
    'Your favourites, recently played games and display settings are kept in your own browser, not on our ' +
      'servers. If you like or dislike a game, we set a cookie with a random value so each visitor votes ' +
      'once per game; we keep only a scrambled code made from it, with your vote. See our ' +
      `${pageLink('/cookie-policy', 'cookie policy')}.`,
  ),
];

const MESSAGES_AND_REPORTS = [
  subheading('When you contact us or report a game'),
  paragraph(
    'The contact form sends us your name, email address, subject, the kind of question and your message. ' +
      'A game report sends the game, the reason, your message, your email address if you give one, the ' +
      'page address and the size of your browser window. With both we keep the browser’s description of ' +
      'itself and a scrambled code made from your IP address, to spot spam and repeated misuse. Our staff ' +
      'keep notes and a history of how each message or report was handled.',
  ),
];

const DEVELOPERS = [
  subheading('When you submit a game'),
  paragraph(
    'A game submission sends us your name or studio name, a contact name, your email address, your ' +
      'website, the details of the game and its files (the game, its icon and screenshots). We keep your ' +
      'acceptance of the developer terms (which version and when), a scrambled code made from your IP ' +
      'address, the review history and the emails we sent you. We use them to check, review and publish ' +
      'the game and to contact you about it. If your game is published, its page shows the developer name ' +
      `and website you gave. See the ${pageLink('/developer-terms', 'developer terms')}.`,
  ),
];

const SECURITY_AND_ERRORS = [
  subheading('To keep the site safe and working'),
  paragraph(
    'Our servers see your IP address with every request, as every website does. We use it in memory to ' +
      'limit how often requests can be sent and to recognise automated traffic, and do not write it to our ' +
      'records or logs. Public forms (sign-up, contact, game reports and game submissions) are protected by ' +
      'Cloudflare Turnstile, which checks that a person is using the form. Cloudflare processes data such as ' +
      'your IP address and details of your browser for this check.',
  ),
  paragraph(
    'When something breaks, our servers send an error report to Sentry. If you allow it in the cookie ' +
      'banner, your browser also sends error reports about the pages you use. Before a report leaves, we ' +
      'remove cookies, sign-in details, the parts of web addresses after “?”, form contents, and any email ' +
      'or IP address in the text; reports carry no user identity and no recording of your screen.',
  ),
];

const WHAT_WE_COLLECT = [
  heading('What we collect and why'),
  ...BROWSING,
  ...ACCOUNTS,
  ...VISITORS_WITHOUT_ACCOUNT,
  ...MESSAGES_AND_REPORTS,
  ...DEVELOPERS,
  ...SECURITY_AND_ERRORS,
];

const LEGAL_BASES = [
  heading('Our legal reasons'),
  paragraph(
    'Where data protection law such as the GDPR or the UK GDPR applies, we rely on these reasons:',
  ),
  table(
    ['What we do', 'Legal reason'],
    [
      ['Run your account, keep your favourites, history and saves', 'Our contract with you'],
      [
        'Answer messages, handle reports, review submitted games',
        'Our contract with you, or our legitimate interest in running the site',
      ],
      [
        'Count plays and visitors with our own statistics, rank games',
        'Our legitimate interest in knowing which games people enjoy, with the privacy safeguards above',
      ],
      [
        'Limit requests, check forms for bots, keep records of misuse, server error reports',
        'Our legitimate interest in keeping the site and its players safe',
      ],
      [
        'Google Analytics, error reports from your browser, and any ads that use cookies',
        'Your consent, which you can withdraw at any time',
      ],
      ['Keep records the law requires, answer lawful requests', 'A legal obligation'],
    ],
  ),
];

const SHARING = [
  heading('Who we share data with'),
  paragraph(
    'We do not sell your personal data and we do not share it for advertising. We use these service ' +
      'providers, who may handle personal data only on our instructions:',
  ),
  list([
    `${OWNER.hostingProvider}: runs the server that holds our database and files. We run the database and ` +
      'file storage ourselves and do not copy them to any other service.',
    `Cloudflare, Inc. (United States): delivers the site, protects it from attacks and runs the Turnstile ` +
      `check (${outsideLink('https://www.cloudflare.com/privacypolicy/', 'Cloudflare’s privacy policy')}).`,
    `Google LLC (United States): Gmail delivers the emails we send you (${outsideLink('https://policies.google.com/privacy', 'Google’s privacy policy')}). ` +
      'If we turn on Google Analytics, it runs only with your consent.',
    `Functional Software, Inc., trading as Sentry (United States): receives the error reports described above ` +
      `(${outsideLink('https://sentry.io/privacy/', 'Sentry’s privacy policy')}).`,
    `Usercentrics A/S (Denmark), maker of Cookiebot: shows the cookie banner and keeps a record of your ` +
      `choice as proof of consent (${outsideLink('https://www.cookiebot.com/en/privacy-policy/', 'Cookiebot’s privacy policy')}).`,
  ]),
  paragraph(
    'Game developers do not receive your personal data from us. Each game runs in its own sealed frame on ' +
      'its own web address and cannot read our cookies or your account. We may also share data when the law ' +
      'requires it, to protect people’s safety or our rights, or with a company that takes over Zappyo, ' +
      'which would have to keep this policy’s promises.',
  ),
];

const ADVERTISING = [
  heading('Advertising'),
  paragraph(
    'We show no advertising today. If we start, ads will come from providers such as Google, who may use ' +
      'cookies to show and measure ads. Before that happens we will update this policy and our ' +
      `${pageLink('/cookie-policy', 'cookie policy')}, and, where the law requires it, ad providers will use ` +
      'cookies or personalise ads only after you agree. Games made for children will never get ' +
      `personalised ads. Our ${pageLink('/advertising-policy', 'advertising policy')} explains the rest.`,
  ),
];

const TRANSFERS = [
  heading('Data sent to other countries'),
  paragraph(
    'Some of our providers are in the United States or other countries whose laws may protect data less ' +
      'than the laws of your country. When we send personal data from the European Economic Area, the ' +
      'United Kingdom or Switzerland to such a country, we use the safeguards the law provides, such as the ' +
      'European Commission’s standard contractual clauses or the provider’s certification under the EU–US ' +
      'Data Privacy Framework. Ask us for details.',
  ),
];

const RETENTION = [
  heading('How long we keep data'),
  table(
    ['Data', 'How long'],
    [
      ['Statistics events', '90 days, then only daily totals remain'],
      [
        'A player account and everything linked to it',
        'Until you delete the account; then at once',
      ],
      ['Sign-in sessions and emailed links', '30 days after they end or expire'],
      ['Contact messages and game reports', '2 years after they were closed'],
      [
        'Files of a game submission that was rejected or not finished',
        'Deleted when it expires, or 90 days after it was rejected',
      ],
      [
        'A short record of each submission and its review',
        'Kept, as a record of what we agreed to publish',
      ],
      ['Records of staff actions in our admin panel', 'At least 2 years'],
      ['Error reports', 'As long as Sentry keeps them under our plan, at most 90 days'],
      ['Server logs', 'Until they are overwritten, usually within days; they hold no IP addresses'],
    ],
  ),
];

const PROTECTION = [
  heading('How we protect data'),
  paragraph(
    'We use encrypted connections everywhere, hash passwords, keep sign-in cookies out of reach of scripts ' +
      'and games, give staff only the access their role needs, record what staff change, and scan every ' +
      'uploaded game for harmful files. No system is perfectly safe; if a breach puts you at risk, we will ' +
      'tell you and the authorities as the law requires.',
  ),
];

const RIGHTS = [
  heading('Your rights'),
  paragraph('Depending on where you live, you may have the right to:'),
  list([
    'see the personal data we hold about you and get a copy of it;',
    'have wrong data corrected;',
    'have your data deleted;',
    'object to, or ask us to limit, how we use it;',
    'receive the data you gave us in a common format, to take it elsewhere;',
    'withdraw your consent at any time, without affecting what was done before;',
    'complain to the data protection authority where you live or work.',
  ]),
  paragraph(
    'You can change your display name, delete your account and all of its data yourself in your account ' +
      'settings, and change your cookie choices with “Cookie settings” at the bottom of every page. For ' +
      `anything else, write to ${OWNER.contactEmail} or use the ${pageLink('/contact-us', 'contact form')}. ` +
      'We may ask you to prove that the data is yours, and we answer within one month.',
  ),
];

const US_STATES = [
  subheading('If you live in the United States'),
  paragraph(
    'Some US states, such as California, give you rights to know, correct and delete your personal ' +
      'information, and to opt out of its sale or its use for targeted advertising. We do not sell personal ' +
      'information and do not share it for targeted advertising, and we treat a Global Privacy Control ' +
      'signal as a request to opt out. We will not treat you differently for using your rights.',
  ),
];

const CHILDREN = [
  heading('Children'),
  paragraph(
    'Many of our games suit all ages, and anyone can play without an account. Player accounts are only for ' +
      `people aged at least ${OWNER.minimumAge}, or older where the law of your country requires it for you ` +
      'to agree to the use of your data yourself. We do not knowingly create accounts for younger children ' +
      'or ask them for personal data.',
  ),
  paragraph(
    'If you are a parent or guardian and think your child has given us personal data, contact us and we ' +
      'will delete it. Games made for children never get personalised advertising.',
  ),
];

const OTHER_SITES = [
  heading('Games and links from other websites'),
  paragraph(
    'A few games are shown from another website inside our page, and some pages link to other sites. Those ' +
      'sites have their own privacy practices and may set their own cookies; this policy does not cover them.',
  ),
];

const CHANGES_AND_CONTACT = [
  heading('Changes to this policy'),
  paragraph(
    'We will update this policy when what we do changes. The date at the top of the page shows the latest ' +
      'version. If a change matters, we will also tell account holders by email or on the site.',
  ),
  heading('Contact'),
  paragraph(
    `Write to ${OWNER.legalName}, ${OWNER.postalAddress}, email ${OWNER.contactEmail}, or use the ` +
      `${pageLink('/contact-us', 'contact form')}.`,
  ),
];

/** `/privacy-policy`. */
export const PRIVACY_POLICY: PolicyPage = policyPage('privacy-policy', 'Privacy policy', true, [
  ...WHO_WE_ARE,
  ...SHORT_VERSION,
  ...WHAT_WE_COLLECT,
  ...LEGAL_BASES,
  ...SHARING,
  ...ADVERTISING,
  ...TRANSFERS,
  ...RETENTION,
  ...PROTECTION,
  ...RIGHTS,
  ...US_STATES,
  ...CHILDREN,
  ...OTHER_SITES,
  ...CHANGES_AND_CONTACT,
]);
