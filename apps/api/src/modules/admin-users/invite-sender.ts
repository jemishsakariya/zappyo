/**
 * Sends the invite link to a new admin. Until the email job exists (P1-BE-20), outside production the link
 * is written to the log so a developer can open it; in production nothing is sent and a warning is logged.
 */
import type { Logger } from 'pino';

export interface AdminInvite {
  adminUserId: string;
  email: string;
  displayName: string;
  /** The admin panel page that sets the first password, with the one-time token. */
  inviteUrl: string;
  expiresAt: Date;
}

export interface InviteSender {
  send(invite: AdminInvite): Promise<void>;
}

export function createLogInviteSender({
  logger,
  showLink,
}: {
  logger: Logger;
  /** `false` in production: the link is a credential and must not reach the logs. */
  showLink: boolean;
}): InviteSender {
  return {
    send({ adminUserId, inviteUrl, expiresAt }) {
      if (showLink) {
        logger.info(
          { adminUserId, inviteUrl, expiresAt: expiresAt.toISOString() },
          'admin invite link (development: no email is sent yet)',
        );
      } else {
        logger.warn({ adminUserId }, 'admin invite created, but invite emails are not set up yet');
      }
      return Promise.resolve();
    },
  };
}
