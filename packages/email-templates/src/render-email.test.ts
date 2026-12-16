import type { EmailMessage } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { escapeHtml, formatUtc, oneLine } from './layout.js';
import { renderEmail } from './render-email.js';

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

/** A value someone else typed, with markup, quotes and a line break. */
const HOSTILE = `<script>alert("x")</script> & 'Tom'`;
const ESCAPED = '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Tom&#39;';

const PHASE_6_EMAILS: Array<{ name: string; message: EmailMessage; expected: string[] }> = [
  {
    name: 'submission-verify-email',
    message: {
      template: 'submission-verify-email',
      variables: {
        contactName: HOSTILE,
        gameTitle: `Owl\nRun ${HOSTILE}`,
        verifyUrl: 'https://zappyo.test/submit-game/verify?token=abc',
        expiresAt: '2026-12-17T10:00:00.000Z',
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    },
    expected: [
      'Confirm my email: https://zappyo.test/submit-game/verify?token=abc',
      '17 December 2026 at 10:00 UTC',
      'https://zappyo.test/submit-game/status?token=st',
    ],
  },
  {
    name: 'submission-received',
    message: {
      template: 'submission-received',
      variables: {
        contactName: HOSTILE,
        gameTitle: HOSTILE,
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    },
    expected: ['See my submission: https://zappyo.test/submit-game/status?token=st'],
  },
  {
    name: 'submission-changes-requested',
    message: {
      template: 'submission-changes-requested',
      variables: {
        contactName: 'Asha',
        gameTitle: 'Owl Run',
        message: `Please add a pause button.\n${HOSTILE}`,
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    },
    expected: ['What the reviewer asks:', '> Please add a pause button.', `> ${HOSTILE}`],
  },
  {
    name: 'submission-approved',
    message: {
      template: 'submission-approved',
      variables: {
        contactName: 'Asha',
        gameTitle: 'Owl Run',
        message: HOSTILE,
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    },
    expected: ['was approved', 'it is not public yet', 'A note from the reviewer:'],
  },
  {
    name: 'submission-rejected',
    message: {
      template: 'submission-rejected',
      variables: {
        contactName: 'Asha',
        gameTitle: 'Owl Run',
        reason: HOSTILE,
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    },
    expected: ['The reason:', `> ${HOSTILE}`],
  },
  {
    name: 'staff-new-submission',
    message: {
      template: 'staff-new-submission',
      variables: {
        gameTitle: HOSTILE,
        developerName: HOSTILE,
        gameType: 'HTML5',
        reviewUrl: 'https://admin.zappyo.test/submissions/1',
      },
    },
    expected: ['Type: HTML5', 'Review it: https://admin.zappyo.test/submissions/1'],
  },
  {
    name: 'staff-submission-auto-rejected',
    message: {
      template: 'staff-submission-auto-rejected',
      variables: {
        gameTitle: 'Owl Run',
        developerName: HOSTILE,
        reason: 'Malware found: Eicar-Test-Signature',
        reviewUrl: 'https://admin.zappyo.test/submissions/1',
      },
    },
    expected: ['> Malware found: Eicar-Test-Signature'],
  },
  {
    name: 'staff-contact-received',
    message: {
      template: 'staff-contact-received',
      variables: {
        name: HOSTILE,
        email: 'asha@example.com',
        subject: `Hello\r\nBcc: someone@example.com`,
        inquiryTypeLabel: 'Advertising',
        message: HOSTILE,
        inboxUrl: 'https://admin.zappyo.test/inbox/contact',
      },
    },
    expected: ['Type: Advertising', '<asha@example.com>'],
  },
  {
    name: 'staff-copyright-report',
    message: {
      template: 'staff-copyright-report',
      variables: {
        gameTitle: 'Owl Run',
        message: HOSTILE,
        reporterEmail: null,
        pageUrl: 'https://zappyo.test/game/owl-run',
        reportUrl: 'https://admin.zappyo.test/inbox/game-reports',
      },
    },
    expected: ['Reporter: No email given', 'Page: https://zappyo.test/game/owl-run'],
  },
  {
    name: 'staff-external-game-failing',
    message: {
      template: 'staff-external-game-failing',
      variables: {
        gameTitle: HOSTILE,
        externalUrl: 'https://games.example.com/owl',
        failureCount: 3,
        lastFailure: 'The address answered 404.',
        gameUrl: 'https://admin.zappyo.test/games/1',
      },
    },
    expected: ['3 days in a row', 'Last problem: The address answered 404.'],
  },
  {
    name: 'email-settings-test',
    message: {
      template: 'email-settings-test',
      variables: {
        sentByName: HOSTILE,
        settingsUrl: 'https://admin.zappyo.test/settings/email',
      },
    },
    expected: [
      'sent this test',
      'Open the email settings: https://admin.zappyo.test/settings/email',
    ],
  },
];

describe('Phase 6 email templates', () => {
  it('covers every Phase 6 template', () => {
    expect(PHASE_6_EMAILS).toHaveLength(11);
  });

  it.each(PHASE_6_EMAILS)('$name has a text part and escapes what people typed', (sample) => {
    const email = renderEmail(sample.message);

    for (const line of sample.expected) {
      expect(email.text).toContain(line);
    }
    expect(email.html).not.toContain('<script>');
    expect(email.text).toContain('— Zappyo');
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.subject.length).toBeGreaterThan(0);
    const typedValues = JSON.stringify(sample.message.variables).includes('<script>');
    if (typedValues) {
      expect(email.html).toContain(ESCAPED);
    }
  });

  it('leaves the reviewer note out of an approval without one', () => {
    const email = renderEmail({
      template: 'submission-approved',
      variables: {
        contactName: 'Asha',
        gameTitle: 'Owl Run',
        message: '  ',
        statusUrl: 'https://zappyo.test/submit-game/status?token=st',
      },
    });
    expect(email.text).not.toContain('A note from the reviewer');
  });

  it('keeps a header-like subject on one line', () => {
    const email = renderEmail({
      template: 'staff-contact-received',
      variables: {
        name: 'Asha',
        email: 'asha@example.com',
        subject: 'Hello\r\nBcc: someone@example.com',
        inquiryTypeLabel: 'General',
        message: 'Hi',
        inboxUrl: 'https://admin.zappyo.test/inbox/contact',
      },
    });
    expect(email.subject).toBe('Contact: Hello Bcc: someone@example.com');
  });
});

describe('oneLine', () => {
  it('turns line breaks and control characters into single spaces and shortens long text', () => {
    expect(oneLine('a\r\n\tb\u0000c')).toBe('a b c');
    expect(oneLine('x'.repeat(100), 10)).toBe(`${'x'.repeat(9)}…`);
  });
});
