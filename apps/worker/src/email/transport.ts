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
  /** Shown as the sender's name; the address stays `EMAIL_FROM`'s. */
  fromName?: string;
  replyTo?: string;
}

/** The address of `EMAIL_FROM`, which may be `Name <address>` or the bare address. */
export function senderAddress(from: string): string {
  const match = /<([^<>]+)>\s*$/.exec(from);
  return (match?.[1] ?? from).trim();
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

/**
 * How long the worker waits on the mail server (P8-BE-07): to connect, for its greeting, and for any
 * answer after that. Nodemailer's defaults wait up to 10 minutes for an answer; a mail server that stops
 * answering then holds one of the email queue's slots that long. A timeout fails the attempt, and the
 * `send-email` job tries again later.
 */
export interface SmtpTimeouts {
  connectionTimeoutMs: number;
  greetingTimeoutMs: number;
  socketTimeoutMs: number;
}

export const SMTP_TIMEOUTS: SmtpTimeouts = {
  connectionTimeoutMs: 10_000,
  greetingTimeoutMs: 10_000,
  socketTimeoutMs: 60_000,
};

export function createSmtpTransport(
  smtp: SmtpSettings,
  from: string,
  timeouts: SmtpTimeouts = SMTP_TIMEOUTS,
): EmailTransport {
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    connectionTimeout: timeouts.connectionTimeoutMs,
    greetingTimeout: timeouts.greetingTimeoutMs,
    socketTimeout: timeouts.socketTimeoutMs,
    ...(smtp.user === undefined ? {} : { auth: { user: smtp.user, pass: smtp.password ?? '' } }),
  });
  return {
    async send(email) {
      try {
        const { fromName, replyTo, ...message } = email;
        await transporter.sendMail({
          ...message,
          // An address object: Nodemailer quotes the name, so a name with commas or quotes stays one name.
          from: fromName === undefined ? from : { name: fromName, address: senderAddress(from) },
          ...(replyTo === undefined ? {} : { replyTo }),
        });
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
