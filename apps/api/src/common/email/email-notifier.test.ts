import type { EmailSettings, SendEmailPayload } from '@zappyo/validation';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { ServiceUnavailableError } from '../errors/index.js';
import { createEmailNotifier, recipientHash, type StaffEmail } from './email-notifier.js';
import type { EmailOutbox } from './email-outbox.js';

const SETTINGS: EmailSettings = {
  senderName: 'Zappyo Games',
  replyToAddress: 'help@example.test',
  staffNotificationAddresses: ['staff.one@example.test', 'staff.two@example.test'],
};

const STAFF_EMAIL: StaffEmail = {
  template: 'email-settings-test',
  dedupeKey: 'contact:0190f0f0-0000-7000-8000-000000000001',
  variables: { sentByName: 'Ana', settingsUrl: 'https://admin.zappyo.test/settings/email' },
};

const ONE_EMAIL: SendEmailPayload = {
  ...STAFF_EMAIL,
  to: 'player@example.test',
  dedupeKey: 'one:1',
};

interface Harness {
  sent: SendEmailPayload[];
  logs: string[];
  outbox: EmailOutbox;
}

function harness(failFor: (email: SendEmailPayload) => boolean = () => false): Harness {
  const sent: SendEmailPayload[] = [];
  const logs: string[] = [];
  return {
    sent,
    logs,
    outbox: {
      send(email) {
        if (failFor(email)) {
          return Promise.reject(
            new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'The queue is down.'),
          );
        }
        sent.push(email);
        return Promise.resolve();
      },
    },
  };
}

function logger(logs: string[]): pino.Logger {
  return pino({ level: 'info' }, { write: (line: string) => logs.push(line) });
}

describe('the email notifier', () => {
  it('adds the sender name and reply-to address from the email settings', async () => {
    const { sent, outbox, logs } = harness();
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.resolve(SETTINGS),
      logger: logger(logs),
    });

    expect(await notifier.sendAfterCommit(ONE_EMAIL, { requestId: 'req-1' })).toBe(true);
    expect(sent).toEqual([
      { ...ONE_EMAIL, fromName: 'Zappyo Games', replyTo: 'help@example.test' },
    ]);
  });

  it('leaves out an empty reply-to address and lets a caller replace it', async () => {
    const { sent, outbox, logs } = harness();
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.resolve({ ...SETTINGS, replyToAddress: '' }),
      logger: logger(logs),
    });

    await notifier.sendAfterCommit(ONE_EMAIL, { requestId: null });
    await notifier.sendAfterCommit(ONE_EMAIL, { requestId: null, replyTo: 'visitor@example.test' });
    expect(sent[0]).not.toHaveProperty('replyTo');
    expect(sent[1]?.replyTo).toBe('visitor@example.test');
  });

  it('queues one job per staff address, each with its own dedupe key', async () => {
    const { sent, outbox, logs } = harness();
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.resolve(SETTINGS),
      logger: logger(logs),
    });

    expect(await notifier.notifyStaff(STAFF_EMAIL, { requestId: 'req-1' })).toBe(2);
    expect(sent.map((email) => email.to)).toEqual(SETTINGS.staffNotificationAddresses);
    expect(sent.map((email) => email.dedupeKey)).toEqual([
      `${STAFF_EMAIL.dedupeKey}:${recipientHash('staff.one@example.test')}`,
      `${STAFF_EMAIL.dedupeKey}:${recipientHash('staff.two@example.test')}`,
    ]);
    expect(recipientHash('Staff.One@example.test ')).toBe(recipientHash('staff.one@example.test'));
  });

  it('sends no staff email while no staff address is set', async () => {
    const { sent, outbox, logs } = harness();
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.resolve({ ...SETTINGS, staffNotificationAddresses: [] }),
      logger: logger(logs),
    });

    expect(await notifier.notifyStaff(STAFF_EMAIL, { requestId: null })).toBe(0);
    expect(sent).toEqual([]);
  });

  it('never throws when the queue is down, and logs no address', async () => {
    const { sent, outbox, logs } = harness((email) => email.to === 'staff.one@example.test');
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.resolve(SETTINGS),
      logger: logger(logs),
    });

    expect(await notifier.notifyStaff(STAFF_EMAIL, { requestId: null })).toBe(1);
    expect(sent.map((email) => email.to)).toEqual(['staff.two@example.test']);
    expect(
      await notifier.sendAfterCommit(
        { ...ONE_EMAIL, to: 'staff.one@example.test' },
        { requestId: null },
      ),
    ).toBe(false);
    expect(logs.join('\n')).toContain('Could not queue an email');
    expect(logs.join('\n')).not.toContain('@example.test');
  });

  it('still sends from the default sender when the settings cannot be read', async () => {
    const { sent, outbox, logs } = harness();
    const notifier = createEmailNotifier({
      outbox,
      readEmailSettings: () => Promise.reject(new Error('database down')),
      logger: logger(logs),
    });

    expect(await notifier.sendAfterCommit(ONE_EMAIL, { requestId: null })).toBe(true);
    expect(sent).toEqual([ONE_EMAIL]);
    expect(await notifier.notifyStaff(STAFF_EMAIL, { requestId: null })).toBe(0);
    expect(logs.join('\n')).toContain('Could not read the email settings');
  });
});
