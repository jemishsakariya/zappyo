/**
 * The disclaimer (P8-BE-19): games as they are, games by other developers, a health warning about
 * flashing lights (common on game sites), outside links. The terms and conditions point here.
 */
import { heading, list, pageLink, paragraph, policyPage, type PolicyPage } from './policy-html.js';

/** `/disclaimer`. */
export const DISCLAIMER: PolicyPage = policyPage('disclaimer', 'Disclaimer', false, [
  heading('Games are provided as they are'),
  paragraph(
    'We review every game before it is published and work to keep the site running, but games and the ' +
      'site are provided as they are and as available. A game may have bugs, may not work on every device ' +
      'or browser, and may change or be removed. Saved progress may be lost.',
  ),
  heading('Games by other developers'),
  paragraph(
    'Most games on Zappyo are made by independent developers, and some are shown from their own websites. ' +
      'The views, characters and content in a game are those of its developer, not ours. If a game seems ' +
      'wrong, inappropriate or broken, use “Report a problem” on its page.',
  ),
  heading('Health warning'),
  paragraph(
    'A small number of people may have seizures when they see flashing lights or patterns, including in ' +
      'video games, even with no history of epilepsy. If you or anyone in your family has had a seizure, ' +
      'ask a doctor before playing. Stop playing at once and see a doctor if you feel dizzy, have blurred ' +
      'vision, twitching, or any loss of awareness.',
  ),
  list([
    'Play in a well-lit room, and not too close to the screen.',
    'Take a break of at least 10 minutes every hour.',
    'Do not play when you are tired.',
  ]),
  paragraph('Parents: please watch how your children play and how long.'),
  heading('Information on the site'),
  paragraph(
    'Descriptions, guides and blog posts are written to help and entertain. We try to keep them correct but ' +
      'cannot promise they always are, and they are not professional advice.',
  ),
  heading('Links to other websites'),
  paragraph(
    'Some pages link to other websites. We do not control them and are not responsible for their content, ' +
      'their safety or how they use your data.',
  ),
  heading('More'),
  paragraph(
    `Our ${pageLink('/terms-and-conditions', 'terms and conditions')} set out the full limits of our ` +
      'responsibility.',
  ),
]);
