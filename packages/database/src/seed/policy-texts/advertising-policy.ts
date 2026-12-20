/**
 * The advertising policy (P8-BE-19). No ads at launch (owner's answer 23, 2026-12-19); the rest says what
 * the ad system does when an admin turns it on (kyp/frontend/ads-and-consent.md, decision 0027): slots
 * labelled "Advertisement", never over game controls, ad breaks only through the Game SDK with frequency
 * limits, consent first, no personalised ads on child-directed games, `ads.txt`.
 */
import { heading, list, pageLink, paragraph, policyPage, type PolicyPage } from './policy-html.js';

/** `/advertising-policy`. */
export const ADVERTISING_POLICY: PolicyPage = policyPage(
  'advertising-policy',
  'Advertising policy',
  false,
  [
    heading('Ads on Zappyo today'),
    paragraph(
      'Zappyo shows no advertising at the moment. Ads may help keep the site free later; this page says how ' +
        'they will work if we turn them on, and we will update it before we do.',
    ),
    heading('Where ads may appear'),
    list([
      'In marked spaces on our pages, such as beside or below a game, each labelled “Advertisement”.',
      'In short breaks inside a game, only when the game asks for one at a natural pause, and never more ' +
        'often than our limits allow.',
      'Never on top of a game or its controls, and never in a way that makes you click by accident.',
    ]),
    heading('Your consent and your privacy'),
    list([
      'Where the law requires it, ad providers may use cookies or show personalised ads only after you ' +
        'agree in the cookie banner. You can change your mind with “Cookie settings” at the bottom of every ' +
        'page.',
      'Games made for children never get personalised ads.',
      `Our ${pageLink('/privacy-policy', 'privacy policy')} and ${pageLink('/cookie-policy', 'cookie policy')} ` +
        'will list every ad provider before it is used.',
    ]),
    heading('Who provides the ads'),
    paragraph(
      'We plan to work with established ad networks such as Google AdSense, Google Ad Manager and Google’s ' +
        'ads for HTML5 games, which follow their own advertising policies, and to show our own promotions. ' +
        'Our authorised sellers will be listed in our ads.txt file.',
    ),
    heading('Rules for ads'),
    list([
      'Ads must be clearly ads, honest and legal, and suitable for a family audience.',
      'We do not accept ads that pretend to be games, buttons or system messages.',
      'We never pay or ask anyone to click ads.',
    ]),
    heading('Report an ad'),
    paragraph(
      'If you see an ad that is offensive, misleading or broken, use “Report a problem” on the game’s page ' +
        `and choose “Advertising concern”, or use the ${pageLink('/contact-us', 'contact form')}.`,
    ),
    heading('Advertise with us'),
    paragraph(
      `To ask about advertising or partnerships, use the ${pageLink('/contact-us', 'contact form')} and choose ` +
        '“Advertising”.',
    ),
  ],
);
