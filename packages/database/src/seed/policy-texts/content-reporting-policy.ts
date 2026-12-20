/**
 * The content reporting policy (P8-BE-19). Facts from the code: the game report form and its seven reasons
 * (`REPORT_REASON_LABELS`), an optional email, the Turnstile check, the admin inbox with statuses and
 * priority (copyright first), the per-game emergency disable, reports kept 2 years after they are closed.
 * Its shape (how to report, what happens, statement of reasons, asking again) follows what the EU Digital
 * Services Act expects of a hosting service's notice and action process.
 */
import { heading, list, pageLink, paragraph, policyPage, type PolicyPage } from './policy-html.js';

/** `/content-reporting-policy`. */
export const CONTENT_REPORTING_POLICY: PolicyPage = policyPage(
  'content-reporting-policy',
  'Content reporting policy',
  false,
  [
    heading('What you can report'),
    paragraph(
      'Anyone can report a game, an ad or anything else on Zappyo that is broken, inappropriate, misleading, ' +
        'unsafe or illegal. You do not need an account.',
    ),
    heading('How to report'),
    list([
      '<strong>A game:</strong> on the game’s page, choose “Report a problem”, pick a reason (game not ' +
        'loading, broken controls, inappropriate content, copyright concern, misleading content, advertising ' +
        'concern or other) and tell us what you saw. Add your email address if you want a reply.',
      `<strong>Anything else:</strong> use the ${pageLink('/contact-us', 'contact form')} and give the page ` +
        'address.',
      `<strong>Copyright:</strong> follow the ${pageLink('/copyright-and-takedown', 'copyright and takedown policy')}, ` +
        'which says what a notice must contain.',
    ]),
    paragraph(
      'Please explain clearly why you think the content is a problem, and, if you think it is illegal, which law it ' +
        'breaks. A short bot check protects the form from spam.',
    ),
    heading('What happens next'),
    list([
      'Every report goes to our team’s inbox. Copyright and safety reports are looked at first.',
      'We aim to review every report within 7 days, and much sooner when players may be at risk.',
      'If a game breaks our rules or the law, we fix, hide or remove it. We can switch a game off at once.',
      'If you left your email address, we may write to tell you what we decided.',
      'When we remove or limit a developer’s game, we tell the developer why.',
    ]),
    heading('Asking us to look again'),
    paragraph(
      'If you disagree with a decision, as the person who reported or as the developer, reply to our email or ' +
        'use the contact form within 6 months. We will look at it again, by someone other than the first ' +
        'reviewer where we can. In the European Union you may also use a certified out-of-court dispute body or the courts.',
    ),
    heading('Misuse of reports'),
    paragraph(
      'Please report honestly. If someone keeps sending reports that are clearly unfounded, we may stop ' +
        'handling their reports for a time.',
    ),
    heading('Your data'),
    paragraph(
      'We keep reports and how we handled them for 2 years after they are closed. Our ' +
        `${pageLink('/privacy-policy', 'privacy policy')} explains what a report contains.`,
    ),
  ],
);
