/**
 * `POST /v1/admin/settings/email/test` (P6-BE-15): queues the `email-settings-test` email, from the saved
 * `email` settings, to the given address or to the admin who asked. Unlike the emails sent after a change,
 * this one is the whole request, so a queue that is down answers `503` and the admin can try again.
 */
import { EmailSettingsSchema, type SendTestEmailBody } from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { emailSenderOf, type EmailOutbox } from '../../common/email/index.js';
import type { SettingsService } from './settings.service.js';

export interface TestEmailSender {
  send(actor: AdminSessionContext, body: SendTestEmailBody, requestId: string): Promise<void>;
}

export interface TestEmailSenderDependencies {
  settings: Pick<SettingsService, 'getGroup'>;
  outbox: EmailOutbox;
  adminOrigin: string;
}

export function createTestEmailSender({
  settings,
  outbox,
  adminOrigin,
}: TestEmailSenderDependencies): TestEmailSender {
  return {
    async send(actor, body, requestId) {
      const email = EmailSettingsSchema.parse((await settings.getGroup('email')).values);
      await outbox.send(
        {
          template: 'email-settings-test',
          to: body.to ?? actor.email,
          // Every click sends a new email.
          dedupeKey: `email-settings-test:${globalThis.crypto.randomUUID()}`,
          variables: {
            sentByName: actor.displayName,
            settingsUrl: new URL('/system/settings/email', adminOrigin).toString(),
          },
          ...emailSenderOf(email),
        },
        { requestId },
      );
    },
  };
}
