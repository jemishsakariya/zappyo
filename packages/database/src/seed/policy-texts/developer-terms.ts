/**
 * The developer terms (P8-BE-19): what a developer agrees to when sending a game through `/submit-game`.
 * Submissions open only while this page is published, and each submission records the revision it accepted
 * (`developer-terms@r<n>`, decision 0028 section 3). Facts from the code: files scanned in quarantine, a
 * private preview, conversion to a draft game, the developer name and website shown on the game page, the
 * per-game emergency disable, no payments and no ads at launch (owner's answer 23, 2026-12-19).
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
    `These terms are an agreement between you, the developer, and ${OWNER.legalName} (“Zappyo”, “we”, ` +
      `“us”), ${OWNER.postalAddress}, ${OWNER.country}. They apply to every game you send us. You accept ` +
      'them when you tick the box on the submission form; we record which version you accepted and when. ' +
      `The ${pageLink('/submission-guidelines', 'game submission guidelines')} and our ` +
      `${pageLink('/terms-and-conditions', 'terms and conditions')} also apply.`,
  ),
  paragraph(
    'If you submit for a studio or company, you confirm that you may accept these terms for it, and “you” ' +
      'means that studio or company. You must be an adult; a younger developer needs a parent or guardian ' +
      'to accept these terms for them.',
  ),
];

const YOUR_PROMISES = [
  heading('Your game and your promises'),
  paragraph('You keep every right you have in your game. When you submit it, you promise that:'),
  list([
    'you made the game, or you have the rights needed to let us publish it under these terms, including ' +
      'for its code, art, music, sounds, fonts, names and any other material in it;',
    'the game, its title, description and pictures do not infringe anyone’s rights and are not misleading;',
    'the game contains no viruses, malware, hidden features, cryptocurrency mining or code that tracks ' +
      'players without telling them;',
    'you told us on the form about every ad, analytics or other outside service the game uses, and the game ' +
      'contacts no other service;',
    'the game does not collect personal data from players, unless we have agreed to it in writing and it ' +
      'complies with data protection and children’s privacy laws;',
    'the game follows our submission guidelines and the law of the places where it will be played.',
  ]),
  paragraph('If any of this stops being true, tell us at once.'),
];

const LICENCE = [
  heading('What you allow us to do'),
  paragraph(
    'You give us a worldwide, non-exclusive, royalty-free licence, for as long as your game is on Zappyo and ' +
      'for the time we need to remove it afterwards, to:',
  ),
  list([
    'store, copy, scan and test the game and its files;',
    'host it and let anyone play it free of charge on Zappyo, on any device, in a sandboxed frame;',
    'make technical changes needed to run it safely and well, such as choosing its start page, setting ' +
      'how its files are sent, compressing pictures, and connecting it to our player and Game SDK, without ' +
      'changing its content;',
    'show its name, your developer name and website, descriptions, screenshots, pictures and short clips ' +
      'on Zappyo, in search engines and social media, and in our promotion of Zappyo;',
    'write or edit its title, description, how-to-play text, categories, tags, age classification and ' +
      'search information on Zappyo.',
  ]),
  paragraph(
    'We may let our service providers (for example, our hosting and network providers) do these things for ' +
      'us. We will not sell your game, or let others publish it outside Zappyo, without your written ' +
      'permission.',
  ),
];

const REVIEW = [
  heading('Review and publication'),
  paragraph(
    'Every submission is scanned and reviewed by our team. We may accept, ask for changes or decline any ' +
      'game, at our discretion, and we do not have to publish a game we accepted or keep it on the site. ' +
      'We decide where and how games appear on Zappyo. We give a reason when we decline a game or ask for ' +
      'changes.',
  ),
];

const MONEY = [
  heading('Money'),
  paragraph(
    'Submitting and publishing a game is free, and we do not pay for games. Zappyo shows no ads today. We may ' +
      'later show ads on the site, including on the pages of your game and in breaks your game asks for ' +
      'through the Game SDK; that revenue is ours, unless we have signed a separate written agreement with ' +
      'you, for example to share it. We will tell you by email before ads start on your game’s page.',
  ),
];

const UPDATES_AND_REMOVAL = [
  heading('Updates and removal'),
  subheading('Updates'),
  paragraph(
    'To update your game, contact us; we check every new version as we checked the first before it goes live.',
  ),
  subheading('Removal at your request'),
  paragraph(
    'You may ask us to remove your game at any time through the contact form or by email. We will take it ' +
      'off the site within 14 days. Copies in caches and in our own records may take a little longer to go.',
  ),
  subheading('Removal by us'),
  paragraph(
    'We may hide, switch off or remove your game at any time, at once and without notice when it may harm ' +
      'players or break the law: for example after a copyright notice, a security problem, a broken game or ' +
      `a breach of these terms. We will usually tell you why. See our ` +
      `${pageLink('/copyright-and-takedown', 'copyright and takedown policy')}.`,
  ),
];

const DATA = [
  heading('Your information'),
  paragraph(
    'We use the details you give on the form to review your game, to contact you about it and to credit you. ' +
      'Your developer name and website are shown on your game’s page; your email address is never shown. Read ' +
      `our ${pageLink('/privacy-policy', 'privacy policy')} for how long we keep submissions and their files.`,
  ),
];

const RESPONSIBILITY = [
  heading('Responsibility'),
  paragraph(
    'You are responsible for your game. If someone makes a claim against us because your game, or the ' +
      'details you gave us, broke these terms or someone’s rights, you will cover our reasonable costs and ' +
      'losses from that claim, and we will tell you about the claim promptly and let you help defend it.',
  ),
  paragraph(
    'We host games as they are and do not promise any number of players or any result. As far as the law ' +
      'allows, we are not responsible for indirect losses or lost profits, and our total responsibility to ' +
      'you under these terms is limited to 100 euros. Nothing here limits a responsibility the law does not ' +
      'allow to be limited.',
  ),
];

const END_AND_CHANGES = [
  heading('Ending these terms'),
  paragraph(
    'These terms last while any of your games is on Zappyo. They end for a game when it is removed, except ' +
      'the parts that by their nature continue, such as your promises and responsibility.',
  ),
  heading('Changes to these terms'),
  paragraph(
    'We may change these terms. A new submission must accept the version shown at that time. For games ' +
      'already on Zappyo, we will email you before an important change takes effect; if you do not accept ' +
      'it, ask us to remove your game.',
  ),
  heading('Law and contact'),
  paragraph(
    `These terms are governed by ${OWNER.governingLaw}, and disputes go to ${OWNER.courts}. Questions: ` +
      `${OWNER.contactEmail} or the ${pageLink('/contact-us', 'contact form')}.`,
  ),
];

/** `/developer-terms`: publishing it opens submissions (decision 0028 section 3). */
export const DEVELOPER_TERMS: PolicyPage = policyPage('developer-terms', 'Developer terms', true, [
  ...ABOUT,
  ...YOUR_PROMISES,
  ...LICENCE,
  ...REVIEW,
  ...MONEY,
  ...UPDATES_AND_REMOVAL,
  ...DATA,
  ...RESPONSIBILITY,
  ...END_AND_CHANGES,
]);
