/**
 * The community guidelines (P8-BE-19). Zappyo has no chat, comments or public profiles: what players do
 * together is vote, report and write to us, and what developers do is submit games. The rules cover those.
 */
import { heading, list, pageLink, paragraph, policyPage, type PolicyPage } from './policy-html.js';

/** `/community-guidelines`. */
export const COMMUNITY_GUIDELINES: PolicyPage = policyPage(
  'community-guidelines',
  'Community guidelines',
  false,
  [
    heading('Why we have guidelines'),
    paragraph(
      'Zappyo is for everyone, including families and young players. These guidelines keep it fair, safe ' +
        `and fun. They are part of our ${pageLink('/terms-and-conditions', 'terms and conditions')}.`,
    ),
    heading('For players'),
    list([
      'Vote honestly. Like or dislike a game because of how it plays, not to push it up or down.',
      'Report real problems. Reports help us fix and remove games; false or spam reports slow that down.',
      'Be respectful when you write to us. We do not answer abuse or threats.',
      'Choose a display name that is not offensive and does not pretend to be someone else.',
      'Play fair. Do not use bots, scripts or tricks to fake plays, votes or favourites, or to break the site.',
      'Protect yourself: never share your password, and be wary of anything asking for personal details.',
    ]),
    heading('For developers'),
    list([
      'Submit only games you have the right to publish.',
      'Describe your game honestly, with real screenshots and an accurate title.',
      'Do not try to get around our review, our security checks or the game sandbox.',
      'Do not manipulate plays, votes or rankings, or ask players to do it for you.',
      `Follow the ${pageLink('/submission-guidelines', 'submission guidelines')} and the ` +
        `${pageLink('/developer-terms', 'developer terms')}.`,
    ]),
    heading('What happens when the rules are broken'),
    paragraph(
      'Depending on how serious it is and whether it happens again, we may ignore votes or reports, hide ' +
        'or remove a game, stop accepting games from a developer, or close an account. When we act on ' +
        'an account or a game, we tell the person concerned why, unless the law or someone’s safety prevents ' +
        'it, and they can ask us to look at the decision again through the ' +
        `${pageLink('/contact-us', 'contact form')}.`,
    ),
    heading('See something wrong?'),
    paragraph(
      `Read our ${pageLink('/content-reporting-policy', 'content reporting policy')} to learn how to report a ` +
        'game, an ad or anything else on the site.',
    ),
  ],
);
