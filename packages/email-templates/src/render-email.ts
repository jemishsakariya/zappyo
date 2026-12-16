/**
 * One case per email template (kyp/backend/jobs-and-worker.md, email queue). The worker renders to send;
 * the API renders the same function for the admin's email preview. Values are plain text: the layout
 * escapes them.
 */
import type { EmailMessage } from '@zappyo/validation';

import { formatUtc, oneLine, renderLayout, type RenderedEmail } from './layout.js';

const STATUS_FOOTNOTE =
  'You can follow your submission at any time with the button above. Keep this email: the link is your way back.';

export function renderEmail(message: EmailMessage): RenderedEmail {
  switch (message.template) {
    case 'admin-invite': {
      const { displayName, inviteUrl, expiresAt } = message.variables;
      return renderLayout({
        subject: 'You are invited to the Zappyo admin panel',
        paragraphs: [
          `Hello ${displayName},`,
          'You have been given an account on the Zappyo admin panel. Choose your password to start. After that you will set up two-factor sign-in with an authenticator app.',
        ],
        button: { label: 'Choose your password', url: inviteUrl },
        footnote: `This link works once, until ${formatUtc(expiresAt)}. If you did not expect this email, you can ignore it.`,
      });
    }
    case 'admin-password-reset': {
      const { displayName, resetUrl, expiresAt } = message.variables;
      return renderLayout({
        subject: 'Reset your Zappyo admin password',
        paragraphs: [
          `Hello ${displayName},`,
          'Someone asked to reset the password of your Zappyo admin account. If it was you, choose a new password. You will still need your two-factor code to sign in.',
        ],
        button: { label: 'Choose a new password', url: resetUrl },
        footnote: `This link works once, until ${formatUtc(expiresAt)}. If you did not ask for it, ignore this email: your password stays the same.`,
      });
    }
    case 'player-verify-email': {
      const { displayName, verifyUrl, expiresAt } = message.variables;
      return renderLayout({
        subject: 'Confirm your email for Zappyo',
        paragraphs: [
          `Hello ${displayName},`,
          'Thanks for creating a Zappyo account. Confirm your email to keep your favorites and game progress in your account.',
        ],
        button: { label: 'Confirm my email', url: verifyUrl },
        footnote: `This link works once, until ${formatUtc(expiresAt)}. If you did not create an account, you can ignore this email.`,
      });
    }
    case 'player-password-reset': {
      const { displayName, resetUrl, expiresAt } = message.variables;
      return renderLayout({
        subject: 'Reset your Zappyo password',
        paragraphs: [
          `Hello ${displayName},`,
          'Someone asked to reset the password of your Zappyo account. If it was you, choose a new password. You will be logged out on every device.',
        ],
        button: { label: 'Choose a new password', url: resetUrl },
        footnote: `This link works once, until ${formatUtc(expiresAt)}. If you did not ask for it, ignore this email: your password stays the same.`,
      });
    }
    case 'player-account-exists': {
      const { displayName, loginUrl, forgotPasswordUrl } = message.variables;
      return renderLayout({
        subject: 'You already have a Zappyo account',
        paragraphs: [
          `Hello ${displayName},`,
          'Someone tried to create a Zappyo account with this email, but you already have one. If it was you, just log in.',
          `Forgot your password? Choose a new one here: ${forgotPasswordUrl}`,
        ],
        button: { label: 'Log in', url: loginUrl },
        footnote: 'If it was not you, you can ignore this email: nothing has changed.',
      });
    }
    case 'submission-verify-email': {
      const { contactName, gameTitle, verifyUrl, expiresAt, statusUrl } = message.variables;
      return renderLayout({
        subject: `Confirm your email to send “${oneLine(gameTitle)}” to Zappyo`,
        paragraphs: [
          `Hello ${contactName},`,
          `Thanks for sending “${gameTitle}” to Zappyo. Confirm your email so we can review it. Nothing reaches our reviewers before you do.`,
          `You can follow your submission here: ${statusUrl}`,
        ],
        button: { label: 'Confirm my email', url: verifyUrl },
        footnote: `This link works once, until ${formatUtc(expiresAt)}. If you did not send a game to Zappyo, you can ignore this email.`,
      });
    }
    case 'submission-received': {
      const { contactName, gameTitle, statusUrl } = message.variables;
      return renderLayout({
        subject: `We received “${oneLine(gameTitle)}”`,
        paragraphs: [
          `Hello ${contactName},`,
          `Your email is confirmed and your files are in. We are checking “${gameTitle}” for safety; then a reviewer will look at it. We will email you when they decide.`,
        ],
        button: { label: 'See my submission', url: statusUrl },
        footnote: STATUS_FOOTNOTE,
      });
    }
    case 'submission-changes-requested': {
      const { contactName, gameTitle, message: request, statusUrl } = message.variables;
      return renderLayout({
        subject: `Changes requested for “${oneLine(gameTitle)}”`,
        paragraphs: [
          `Hello ${contactName},`,
          `A reviewer looked at “${gameTitle}” and asks for some changes before it can go further. Upload the new files from your submission page, then send it for review again.`,
        ],
        quote: { label: 'What the reviewer asks', text: request },
        button: { label: 'Answer the request', url: statusUrl },
        footnote: STATUS_FOOTNOTE,
      });
    }
    case 'submission-approved': {
      const { contactName, gameTitle, message: note, statusUrl } = message.variables;
      return renderLayout({
        subject: `“${oneLine(gameTitle)}” was approved`,
        paragraphs: [
          `Hello ${contactName},`,
          `Good news: “${gameTitle}” was approved. Our team will now prepare its page; it is not public yet. We will be in touch when it is.`,
        ],
        ...(note.trim() === '' ? {} : { quote: { label: 'A note from the reviewer', text: note } }),
        button: { label: 'See my submission', url: statusUrl },
        footnote: STATUS_FOOTNOTE,
      });
    }
    case 'submission-rejected': {
      const { contactName, gameTitle, reason, statusUrl } = message.variables;
      return renderLayout({
        subject: `About your submission “${oneLine(gameTitle)}”`,
        paragraphs: [
          `Hello ${contactName},`,
          `Thank you for sending “${gameTitle}”. We are sorry: we cannot publish it on Zappyo.`,
        ],
        quote: { label: 'The reason', text: reason },
        button: { label: 'See my submission', url: statusUrl },
        footnote:
          'You are welcome to send another game, or this one again once the reason above no longer applies.',
      });
    }
    case 'staff-new-submission': {
      const { gameTitle, developerName, gameType, reviewUrl } = message.variables;
      return renderLayout({
        subject: `New submission to review: ${oneLine(gameTitle)}`,
        paragraphs: ['A submission passed its safety scan and waits for review.'],
        details: [
          { label: 'Game', value: gameTitle },
          { label: 'Developer', value: developerName },
          { label: 'Type', value: gameType },
        ],
        button: { label: 'Review it', url: reviewUrl },
        footnote: 'You get this email because your address is in the staff notification list.',
      });
    }
    case 'staff-submission-auto-rejected': {
      const { gameTitle, developerName, reason, reviewUrl } = message.variables;
      return renderLayout({
        subject: `Submission rejected by the scan: ${oneLine(gameTitle)}`,
        paragraphs: [
          'The safety scan found a problem in a submission and rejected it. Its files are never shown or previewed.',
        ],
        details: [
          { label: 'Game', value: gameTitle },
          { label: 'Developer', value: developerName },
        ],
        quote: { label: 'What the scan found', text: reason },
        button: { label: 'Open the submission', url: reviewUrl },
        footnote: 'You get this email because your address is in the staff notification list.',
      });
    }
    case 'staff-contact-received': {
      const { name, email, subject, inquiryTypeLabel, message: text, inboxUrl } = message.variables;
      return renderLayout({
        subject: `Contact: ${oneLine(subject)}`,
        paragraphs: ['A message arrived through the contact form. Reply to this email to answer.'],
        details: [
          { label: 'From', value: `${name} <${email}>` },
          { label: 'Type', value: inquiryTypeLabel },
          { label: 'Subject', value: subject },
        ],
        quote: { label: 'Message', text },
        button: { label: 'Open in the inbox', url: inboxUrl },
        footnote: 'You get this email because your address is in the staff notification list.',
      });
    }
    case 'staff-copyright-report': {
      const { gameTitle, message: text, reporterEmail, pageUrl, reportUrl } = message.variables;
      return renderLayout({
        subject: `Copyright report: ${oneLine(gameTitle)}`,
        paragraphs: [
          'A visitor reported a copyright problem with a published game. It is marked high priority.',
        ],
        details: [
          { label: 'Game', value: gameTitle },
          { label: 'Reporter', value: reporterEmail ?? 'No email given' },
          ...(pageUrl === null ? [] : [{ label: 'Page', value: pageUrl }]),
        ],
        quote: { label: 'Report', text: text === '' ? '(No details given.)' : text },
        button: { label: 'Open the report', url: reportUrl },
        footnote: 'You get this email because your address is in the staff notification list.',
      });
    }
    case 'staff-external-game-failing': {
      const { gameTitle, externalUrl, failureCount, lastFailure, gameUrl } = message.variables;
      return renderLayout({
        subject: `External game failing: ${oneLine(gameTitle)}`,
        paragraphs: [
          `A published external game failed its daily address check ${failureCount} days in a row. Players may see an error. Check the address, or hide the game until it works again.`,
        ],
        details: [
          { label: 'Game', value: gameTitle },
          { label: 'Address', value: externalUrl },
          { label: 'Last problem', value: lastFailure },
        ],
        button: { label: 'Open the game', url: gameUrl },
        footnote:
          'You get this email because your address is in the staff notification list. It comes at most once a day per game.',
      });
    }
    case 'email-settings-test': {
      const { sentByName, settingsUrl } = message.variables;
      return renderLayout({
        subject: 'Zappyo test email',
        paragraphs: [
          `${sentByName} sent this test from the Zappyo admin panel. If you can read it, emails work: the sender name and reply address are the ones in the email settings.`,
        ],
        button: { label: 'Open the email settings', url: settingsUrl },
        footnote: 'Nothing else happens because of this email.',
      });
    }
  }
}
