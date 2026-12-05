/**
 * Where emails go: an SMTP server through Nodemailer, or, in development without SMTP, the log (so a
 * developer can open invite and reset links). Tests pass a transport that keeps the emails in memory.
 */
import { UnrecoverableError } from 'bullmq';
import { createTransport } from 'nodemailer';
import type { Logger } from 'pino';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailTransport {
  send(email: OutgoingEmail): Promise<void>;
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string | undefined;
  password: string | undefined;
}

/** The SMTP reply code of a Nodemailer error, if it has one. */
function smtpCodeOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const code: unknown = Reflect.get(error, 'responseCode');
  return typeof code === 'number' ? code : null;
}

export function createSmtpTransport(smtp: SmtpSettings, from: string): EmailTransport {
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(smtp.user === undefined ? {} : { auth: { user: smtp.user, pass: smtp.password ?? '' } }),
  });
  return {
    async send(email) {
      try {
        await transporter.sendMail({ from, ...email });
      } catch (error) {
        const code = smtpCodeOf(error);
        // SMTP answers in the 500s are permanent (no such mailbox, wrong login): retrying cannot help.
        if (code !== null && code >= 500 && code < 600) {
          // Only the code: the server's text often repeats the address, which must not be logged.
          throw new UnrecoverableError(
            `The mail server refused the email for good (SMTP ${code}).`,
          );
        }
        if (code !== null) {
          // eslint-disable-next-line preserve-caught-error -- the cause's text can hold the address
          throw new Error(`The mail server could not take the email now (SMTP ${code}).`);
        }
        // No SMTP answer (connection refused, timeout): the message names only the server.
        throw error;
      }
    },
  };
}

export function createLogTransport(logger: Logger): EmailTransport {
  return {
    send({ subject, text }) {
      // Development only (production requires SMTP). The text holds the link; the address is left out.
      logger.info({ subject, text }, 'email (development: no SMTP server, not sent)');
      return Promise.resolve();
    },
  };
}
