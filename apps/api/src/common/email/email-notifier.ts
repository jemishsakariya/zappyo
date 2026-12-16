/**
 * Emails sent after a change was saved (decision 0028 section 6; kyp/backend/jobs-and-worker.md section 4).
 *
 * Rules:
 * - Call it after the commit. The saved change is what matters: an email that cannot be queued is logged
 *   and the request still succeeds, so nothing here throws.
 * - The sender name and the reply-to address come from the `email` settings group. A contact message's
 *   staff email answers to the visitor instead (`replyTo`).
 * - Staff emails go to every `email.staffNotificationAddresses` entry as one job each, so one failing
 *   address does not stop the others. Each job's `dedupeKey` ends with a hash of its address.
 * - Logs never hold an email address: only the template and the `dedupeKey` (which holds ids and hashes).
 */
import type { EmailMessage, EmailSettings, SendEmailPayload } from '@zappyo/validation';
import type { Logger } from 'pino';

import { sha256Hex } from '../crypto/index.js';
import type { EmailOutbox } from './email-outbox.js';

/** A staff email before its recipients are known. `dedupeKey` names the event, such as `contact:<id>`. */
export type StaffEmail = EmailMessage & { dedupeKey: string };

export interface NotifyOptions {
  requestId: string | null;
  /** Replaces the settings' reply-to address, for example with a visitor's address. */
  replyTo?: string;
}

export interface EmailNotifier {
  /** Queues one email. Returns `false`, after logging, when it could not be queued. */
  sendAfterCommit(email: SendEmailPayload, options: NotifyOptions): Promise<boolean>;
  /** Queues one email per staff address. Returns how many were queued (`0` when the list is empty). */
  notifyStaff(email: StaffEmail, options: NotifyOptions): Promise<number>;
}

/** The sender fields of a `send-email` job. */
export type EmailSender = Pick<SendEmailPayload, 'fromName' | 'replyTo'>;

/** The sender name and reply-to address from the `email` settings; `replyTo` replaces the settings' one. */
export function emailSenderOf(settings: EmailSettings, replyTo?: string): EmailSender {
  const address = replyTo ?? settings.replyToAddress;
  return { fromName: settings.senderName, ...(address === '' ? {} : { replyTo: address }) };
}

export interface EmailNotifierDependencies {
  outbox: EmailOutbox;
  readEmailSettings: () => Promise<EmailSettings>;
  logger: Logger;
}

/** The part of a staff `dedupeKey` that tells the recipients apart without showing the address. */
export function recipientHash(address: string): string {
  return sha256Hex(address.trim().toLowerCase()).slice(0, 16);
}

export function createEmailNotifier({
  outbox,
  readEmailSettings,
  logger,
}: EmailNotifierDependencies): EmailNotifier {
  async function settingsOrNull(): Promise<EmailSettings | null> {
    try {
      return await readEmailSettings();
    } catch (error) {
      logger.error({ err: error }, 'Could not read the email settings');
      return null;
    }
  }

  async function queue(email: SendEmailPayload, options: NotifyOptions): Promise<boolean> {
    try {
      await outbox.send(email, { requestId: options.requestId });
      return true;
    } catch (error) {
      logger.error(
        { err: error, template: email.template, dedupeKey: email.dedupeKey },
        'Could not queue an email',
      );
      return false;
    }
  }

  return {
    async sendAfterCommit(email, options) {
      const settings = await settingsOrNull();
      // Without the settings the email still goes, from the default sender.
      const from = settings === null ? {} : emailSenderOf(settings, options.replyTo);
      return queue({ ...email, ...from }, options);
    },

    async notifyStaff(email, options) {
      const settings = await settingsOrNull();
      if (settings === null) {
        return 0;
      }
      const from = emailSenderOf(settings, options.replyTo);
      let queued = 0;
      for (const address of settings.staffNotificationAddresses) {
        const sent = await queue(
          {
            ...email,
            ...from,
            to: address,
            dedupeKey: `${email.dedupeKey}:${recipientHash(address)}`,
          },
          options,
        );
        queued += sent ? 1 : 0;
      }
      if (settings.staffNotificationAddresses.length === 0) {
        logger.info(
          { template: email.template },
          'No staff address is set; the email was not sent',
        );
      }
      return queued;
    },
  };
}
