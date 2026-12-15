/** One function per email template (kyp/backend/jobs-and-worker.md, email queue). */
import type { EmailMessage } from '@zappyo/validation';

import { formatUtc, renderLayout, type RenderedEmail } from './layout.js';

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
  }
}
