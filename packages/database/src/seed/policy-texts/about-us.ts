/** The about page (P8-BE-19): what Zappyo is, in the words of the public site. */
import { OWNER } from './owner-placeholders.js';
import { heading, list, pageLink, paragraph, policyPage, type PolicyPage } from './policy-html.js';

/** `/about-us`. */
export const ABOUT_US: PolicyPage = policyPage('about-us', 'About us', false, [
  heading('Who we are'),
  paragraph(
    'Zappyo is a free website of online games. Every game runs in your browser on a computer, tablet or ' +
      'phone, with nothing to download or install, and you can play without an account. Zappyo is run by ' +
      `${OWNER.legalName}.`,
  ),
  heading('How we choose games'),
  paragraph(
    'Our team plays and reviews every game before it goes live, and we keep checking that games work well ' +
      'and stay suitable for our players. Many games come from independent developers; each game’s page ' +
      'names who made it.',
  ),
  heading('Safe by design'),
  list([
    'Every uploaded game is scanned for harmful files before anyone can play it.',
    'Each game runs in its own sealed frame on its own address, so it cannot see your account or our cookies.',
    'We collect as little data as we can: anonymous play needs none, and we never store IP addresses as ' +
      `they are. Our ${pageLink('/privacy-policy', 'privacy policy')} explains the details.`,
    'Anyone can report a game in two clicks, and we can switch a game off at once if something is wrong.',
  ]),
  heading('For developers'),
  paragraph(
    `Made a browser game? ${pageLink('/submit-game', 'Submit it')} for free and reach new players. Read the ` +
      `${pageLink('/submission-guidelines', 'submission guidelines')} first.`,
  ),
  heading('Contact'),
  paragraph(`Questions or ideas? Use our ${pageLink('/contact-us', 'contact form')}.`),
]);
