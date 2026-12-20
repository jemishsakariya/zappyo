/**
 * The terms of use for players and visitors (P8-BE-19). Developers who submit a game also accept the
 * developer terms. Facts from the code: anonymous play, accounts that may be closed to new sign-ups
 * (`registration.isOpen`), account deletion by the player, the game report form, the emergency disable.
 */
import { OWNER } from './owner-placeholders.js';
import {
  heading,
  list,
  pageLink,
  paragraph,
  policyPage,
  subheading,
  type PolicyPage,
} from './policy-html.js';

const ABOUT = [
  heading('About these terms'),
  paragraph(
    `These terms are an agreement between you and ${OWNER.legalName} (“Zappyo”, “we”, “us”), ` +
      `${OWNER.postalAddress}, ${OWNER.country}. They apply when you use zappyo.games and its games. By ` +
      'using the site you accept them; if you do not, please do not use it.',
  ),
  paragraph(
    `Our ${pageLink('/privacy-policy', 'privacy policy')} and ${pageLink('/cookie-policy', 'cookie policy')} ` +
      `explain how we handle your data. Our ${pageLink('/community-guidelines', 'community guidelines')} and ` +
      `${pageLink('/content-reporting-policy', 'content reporting policy')} are part of these terms. ` +
      `Developers who submit a game also accept the ${pageLink('/developer-terms', 'developer terms')}.`,
  ),
];

const WHO_CAN_USE = [
  heading('Who can use Zappyo'),
  paragraph(
    'Anyone may play without an account. If you are under the age of adulthood where you live, please use ' +
      'Zappyo with the permission of a parent or guardian, who accepts these terms for you.',
  ),
  paragraph(
    `You may open a player account only if you are at least ${OWNER.minimumAge} years old, or older where ` +
      'the law of your country requires it for you to agree to the use of your personal data yourself.',
  ),
];

const ACCOUNTS = [
  heading('Your player account'),
  list([
    'Give a real email address that you control, and keep your password to yourself. You are responsible ' +
      'for what happens in your account.',
    'Choose a display name that does not pretend to be someone else and is not offensive.',
    'Tell us at once if you think someone else has used your account. You can log out of every device ' +
      'from your account settings.',
    'You may delete your account at any time in your account settings. This deletes your favourites, ' +
      'history, likes and game saves straight away, and cannot be undone.',
    'We may pause sign-ups for new accounts at any time.',
  ]),
];

const PLAYING = [
  heading('Playing games'),
  paragraph(
    'Zappyo is free. We give you a personal, non-exclusive right to play the games on the site, in your ' +
      'browser, for your own enjoyment. Most games are made by independent developers, and some are shown ' +
      'from other websites. We review games before we publish them, but we do not make them, and we may ' +
      'change, update or remove any game, feature or page at any time, without notice.',
  ),
  paragraph(
    'Saved progress, favourites and likes are a convenience. Games change, and saves may stop working or be ' +
      'lost when a game is updated or removed.',
  ),
];

const RULES = [
  heading('What you must not do'),
  paragraph('When you use Zappyo, you must not:'),
  list([
    'break the law, or help anyone else to;',
    'copy, download, sell, re-host or embed our games or pages elsewhere, or remove notices from them;',
    'try to get around the protections of the site or of a game, reach parts of the site that are not ' +
      'meant for you, or test our security without our written permission;',
    'send viruses or harmful code, or overload, disrupt or damage the site;',
    'use bots, scrapers or other automated means to use the site, play games, vote or send forms, except ' +
      'search engines that follow our robots.txt file;',
    'inflate or fake plays, likes, favourites or reports;',
    'send false, abusive or threatening messages or reports, or pretend to be someone else;',
    'collect information about other people from the site.',
  ]),
];

const OUR_RIGHTS = [
  heading('Who owns what'),
  paragraph(
    'The Zappyo name, logo, design, text and software belong to us or the people who license them to us. ' +
      'Each game belongs to its developer or to whoever licensed it to them. These terms give you no right to ' +
      'use any of them except to use the site as intended.',
  ),
  paragraph(
    'If you send us ideas or feedback, we may use them freely, without paying you or naming you.',
  ),
];

const REPORTS = [
  heading('Reporting problems and copyright'),
  paragraph(
    'Use “Report a problem” on a game’s page to tell us a game is broken, inappropriate or misleading. If you ' +
      'think a game infringes your copyright, follow our ' +
      `${pageLink('/copyright-and-takedown', 'copyright and takedown policy')}.`,
  ),
];

const SUSPENSION = [
  heading('Ending or limiting your use'),
  paragraph(
    'You may stop using Zappyo at any time. If you break these terms, or we must do so to protect players, ' +
      'the site or others, or because the law requires it, we may limit, suspend or close your access or ' +
      'your account. Unless the law or safety prevents it, we will tell you why and how to ask us to look ' +
      'at the decision again.',
  ),
];

const DISCLAIMERS = [
  heading('Our responsibility to you'),
  subheading('The site is provided as it is'),
  paragraph(
    'We work to keep Zappyo safe, available and working, but we cannot promise that it, or any game, will ' +
      'always be available, free of errors, or right for your needs. As far as the law allows, we give no ' +
      'promises beyond those in these terms. Read our ' +
      `${pageLink('/disclaimer', 'disclaimer')}, including its health warning about flashing lights.`,
  ),
  subheading('Limits'),
  paragraph(
    'As far as the law allows, we are not responsible for losses that were not foreseeable, for loss of ' +
      'saved progress or data, or for losses caused by games, websites or services of other people. Because ' +
      'Zappyo is free, our total responsibility to you for any claim is limited to 100 euros, or the ' +
      'equivalent in your currency.',
  ),
  paragraph(
    'Nothing in these terms limits a responsibility that the law does not allow us to limit, such as for ' +
      'death or personal injury caused by our negligence, for fraud, or your rights as a consumer under the ' +
      'law of the country where you live.',
  ),
];

const CHANGES_AND_LAW = [
  heading('Changes to these terms'),
  paragraph(
    'We may change these terms, for example when the site or the law changes. The date at the top of the ' +
      'page shows the latest version. If a change matters, we will tell account holders by email or on the ' +
      'site before it takes effect. If you keep using Zappyo after a change, the new terms apply; if you do ' +
      'not agree, stop using the site and delete your account.',
  ),
  heading('Law and disputes'),
  paragraph(
    `These terms are governed by ${OWNER.governingLaw}. Disputes go to ${OWNER.courts}. If you are a consumer, ` +
      'you also keep the protection of the mandatory laws of the country where you live, and you may bring a ' +
      'claim in its courts. Please contact us first: most problems can be solved quickly.',
  ),
  heading('Other terms'),
  list([
    'If a court finds part of these terms invalid, the rest still applies.',
    'If we do not enforce a right straight away, we can still enforce it later.',
    'We may transfer these terms to a company that takes over Zappyo; your rights will not be reduced.',
    'These terms, with the policies they name, are the whole agreement between you and us about the site.',
  ]),
  heading('Contact'),
  paragraph(
    `${OWNER.legalName}, ${OWNER.postalAddress}, email ${OWNER.contactEmail}, or the ` +
      `${pageLink('/contact-us', 'contact form')}.`,
  ),
];

/** `/terms-and-conditions`. */
export const TERMS_AND_CONDITIONS: PolicyPage = policyPage(
  'terms-and-conditions',
  'Terms and conditions',
  true,
  [
    ...ABOUT,
    ...WHO_CAN_USE,
    ...ACCOUNTS,
    ...PLAYING,
    ...RULES,
    ...OUR_RIGHTS,
    ...REPORTS,
    ...SUSPENSION,
    ...DISCLAIMERS,
    ...CHANGES_AND_LAW,
  ],
);
