import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { EmailFormSchema, TestEmailFormSchema, emailValuesOf } from './email-settings';

function messagesOf(values: Record<string, unknown>): string[] {
  const result = EmailFormSchema.safeParse(values);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

const VALID = { senderName: 'Zappyo', replyToAddress: '', staffNotificationAddresses: '' };

describe('the email settings form', () => {
  it('shows the staff addresses one per line and sends them as a list, lowercased', () => {
    expect(
      emailValuesOf({
        ...SETTINGS_DEFAULTS.email,
        staffNotificationAddresses: ['a@x.test', 'b@x.test'],
      }),
    ).toEqual({
      senderName: 'Zappyo',
      replyToAddress: '',
      staffNotificationAddresses: 'a@x.test\nb@x.test',
    });
    expect(
      EmailFormSchema.parse({
        ...VALID,
        replyToAddress: ' Help@Zappyo.test ',
        staffNotificationAddresses: 'Team@X.test\n\n  ops@x.test ',
      }),
    ).toEqual({
      senderName: 'Zappyo',
      replyToAddress: 'help@zappyo.test',
      staffNotificationAddresses: ['team@x.test', 'ops@x.test'],
    });
  });

  it('refuses a wrong address, saying which line', () => {
    expect(messagesOf({ ...VALID, staffNotificationAddresses: 'a@x.test\nnot-an-email' })).toEqual([
      'Line 2: use an email address such as team@example.com.',
    ]);
    expect(messagesOf({ ...VALID, staffNotificationAddresses: 'a@x.test\nA@x.test' })).toEqual([
      'Line 2: a@x.test is there twice.',
    ]);
    expect(messagesOf({ ...VALID, replyToAddress: 'nobody' })).toHaveLength(1);
  });

  it('takes at most 10 staff addresses and needs a sender name', () => {
    const eleven = Array.from({ length: 11 }, (_, index) => `s${String(index)}@x.test`).join('\n');
    expect(messagesOf({ ...VALID, staffNotificationAddresses: eleven })).toEqual([
      'Use at most 10 addresses.',
    ]);
    expect(messagesOf({ ...VALID, senderName: '  ' })).toEqual(['Enter the sender name.']);
  });

  it('sends a test email to the address given, or to nobody in particular when empty', () => {
    expect(TestEmailFormSchema.parse({ to: '' })).toEqual({ to: '' });
    expect(TestEmailFormSchema.parse({ to: ' Me@X.test ' })).toEqual({ to: 'me@x.test' });
    expect(TestEmailFormSchema.safeParse({ to: 'me' }).success).toBe(false);
  });
});
