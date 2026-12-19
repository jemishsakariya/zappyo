/**
 * The copyright and takedown policy (P8-BE-19; kyp/security.md section 6: the game report form, this page
 * and the per-game emergency disable). A notice lists what the US DMCA (17 U.S.C. 512) and the EU Digital
 * Services Act (article 16) ask of a notice, so one notice works under both. The "Copyright concern"
 * report reason is high priority in the admin inbox (`HIGH_PRIORITY_GAME_REPORT_REASONS`).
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

const INTRODUCTION = [
  heading('Our approach'),
  paragraph(
    'We respect the rights of creators and expect developers to do the same. Every game is reviewed before ' +
      'it is published, but mistakes happen. If you believe a game or anything else on Zappyo uses your ' +
      'work without permission, tell us and we will act quickly. The same process applies to trademarks and ' +
      'other rights.',
  ),
];

const HOW_TO_REPORT = [
  heading('How to send a notice'),
  list([
    'On the game’s page, use “Report a problem” and choose “Copyright concern”, with your email address ' +
      'so we can reply. Copyright reports go to the top of our queue.',
    `Or email ${OWNER.contactEmail}, or use the ${pageLink('/contact-us', 'contact form')} and choose ` +
      '“Copyright”.',
    `Or write to our designated copyright agent: ${OWNER.copyrightAgent}.`,
  ]),
  subheading('What a notice must contain'),
  list([
    'your name and contact details (postal address, email address, and telephone number if you can);',
    'the work you say is infringed, or, if there are several, a list of them;',
    'the game or page you object to, with its exact address (for example zappyo.games/games/…), and ' +
      'which part of it infringes;',
    'why you believe the use is not allowed;',
    'a statement that you believe in good faith that the use is not authorised by the rights holder, its ' +
      'agent or the law;',
    'a statement that the information in your notice is accurate and, under penalty of perjury, that you ' +
      'are the rights holder or allowed to act for them;',
    'your physical or electronic signature (typing your full name is enough).',
  ]),
  paragraph(
    'We may not be able to act on a notice that misses some of this. A short report through the game page is ' +
      'still welcome: we will look at it and ask for what is missing.',
  ),
];

const WHAT_HAPPENS = [
  heading('What we do'),
  list([
    'We confirm that we received your notice and review it, usually within a few working days, and sooner ' +
      'when the infringement is obvious.',
    'If the notice is valid, we take the game or material down. We can switch a game off at once.',
    'We tell the developer, with a copy of the notice or a summary of it (your contact details may be ' +
      'shared with them so they can answer), and tell you what we decided.',
    'Where the law allows it, we restore material if the developer sends a valid counter-notice and you ' +
      'do not start court action.',
  ]),
];

const COUNTER_NOTICE = [
  heading('If your game was taken down'),
  paragraph(
    'If you are the developer and believe the takedown was a mistake, or that you have the right to use ' +
      `the material, send a counter-notice to ${OWNER.contactEmail} with:`,
  ),
  list([
    'your name, address, telephone number and email address;',
    'the game that was removed and its address before removal;',
    'a statement, under penalty of perjury, that you believe in good faith that it was removed by mistake ' +
      'or because the material was misidentified;',
    'if you live outside the United States, your consent to the courts named in the US law for these ' +
      'notices, and that you accept legal papers from the person who sent the notice;',
    'your physical or electronic signature.',
  ]),
  paragraph(
    'We send the counter-notice to the person who sent the notice. If they do not tell us within 10 to 14 ' +
      'working days that they have started court action, we may put the game back. You may also ask us to ' +
      'look at any decision again, and in the European Union you may use an out-of-court dispute body or ' +
      'the courts.',
  ),
];

const REPEAT_AND_MISUSE = [
  heading('Repeat infringers and false notices'),
  paragraph(
    'We stop accepting games from developers whose games are found to infringe again and again, and remove ' +
      'their games. Sending a notice or counter-notice you know is false can make you liable for the harm it ' +
      'causes; we may ignore notices from people who repeatedly send unfounded ones.',
  ),
];

/** `/copyright-and-takedown`. */
export const COPYRIGHT_AND_TAKEDOWN: PolicyPage = policyPage(
  'copyright-and-takedown',
  'Copyright and takedown policy',
  true,
  [...INTRODUCTION, ...HOW_TO_REPORT, ...WHAT_HAPPENS, ...COUNTER_NOTICE, ...REPEAT_AND_MISUSE],
);
