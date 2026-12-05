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
  }
}
