import { describe, expect, it } from 'vitest';

import { renderEmail } from './index.js';
import { escapeHtml, formatUtc } from './layout.js';

describe('email templates', () => {
  it('escapes HTML, including quotes inside attributes', () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;',
    );
  });

  it('writes times in UTC, so every reader sees the same expiry', () => {
    expect(formatUtc('2026-12-08T10:00:00.000Z')).toBe('8 December 2026 at 10:00 UTC');
  });

  it('renders the invite with the link in the text and in the button', () => {
    const email = renderEmail({
      template: 'admin-invite',
      variables: {
        displayName: 'Ana',
        inviteUrl: 'https://admin.zappyo.test/reset-password?token=abc&x=1',
        expiresAt: '2026-12-08T10:00:00.000Z',
      },
    });
    expect(email.subject).toBe('You are invited to the Zappyo admin panel');
    expect(email.text).toContain(
      'Choose your password: https://admin.zappyo.test/reset-password?token=abc&x=1',
    );
    expect(email.html).toContain(
      'href="https://admin.zappyo.test/reset-password?token=abc&amp;x=1"',
    );
    expect(email.text).toContain('two-factor');
  });

  it('renders the reset email and says two-factor is still needed', () => {
    const email = renderEmail({
      template: 'admin-password-reset',
      variables: {
        displayName: 'Sam',
        resetUrl: 'https://admin.zappyo.test/reset-password?token=xyz',
        expiresAt: '2026-12-05T10:30:00.000Z',
      },
    });
    expect(email.subject).toBe('Reset your Zappyo admin password');
    expect(email.text).toContain('Hello Sam,');
    expect(email.text).toContain('You will still need your two-factor code');
  });

  it('renders the player confirmation email with its link', () => {
    const email = renderEmail({
      template: 'player-verify-email',
      variables: {
        displayName: 'Lee',
        verifyUrl: 'https://zappyo.test/verify-email?token=abc',
        expiresAt: '2026-12-16T10:00:00.000Z',
      },
    });
    expect(email.subject).toBe('Confirm your email for Zappyo');
    expect(email.text).toContain('Hello Lee,');
    expect(email.text).toContain('Confirm my email: https://zappyo.test/verify-email?token=abc');
    expect(email.text).toContain('16 December 2026 at 10:00 UTC');
  });

  it('renders the player reset email and says every device is logged out', () => {
    const email = renderEmail({
      template: 'player-password-reset',
      variables: {
        displayName: 'Lee',
        resetUrl: 'https://zappyo.test/reset-password?token=xyz',
        expiresAt: '2026-12-15T10:30:00.000Z',
      },
    });
    expect(email.subject).toBe('Reset your Zappyo password');
    expect(email.html).toContain('href="https://zappyo.test/reset-password?token=xyz"');
    expect(email.text).toContain('logged out on every device');
  });

  it('renders the account-exists email with the login and forgot-password links', () => {
    const email = renderEmail({
      template: 'player-account-exists',
      variables: {
        displayName: 'Lee <b>',
        loginUrl: 'https://zappyo.test/login',
        forgotPasswordUrl: 'https://zappyo.test/forgot-password',
      },
    });
    expect(email.subject).toBe('You already have a Zappyo account');
    expect(email.text).toContain('Log in: https://zappyo.test/login');
    expect(email.text).toContain('https://zappyo.test/forgot-password');
    expect(email.html).toContain('Hello Lee &lt;b&gt;,');
  });
});
