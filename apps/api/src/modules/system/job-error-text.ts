/**
 * What a job row may show of a job's last error (P7-BE-08). A `send-email` job's error can name the address
 * it was sent to, and any job's error could hold a link with a token in it: both are replaced before the
 * admin sees the text, and the text is cut to `SYSTEM_JOB_ERROR_MAX_LENGTH`.
 */
import { SYSTEM_JOB_ERROR_MAX_LENGTH } from '@zappyo/validation';

const EMAIL_ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/gu;
// Any absolute link: a one-time link can carry its token in the path as well as the query.
const LINK = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/giu;

export const REMOVED_ADDRESS = '[address removed]';
export const REMOVED_LINK = '[link removed]';

/** The error text with addresses and links removed, cut to the length a job row allows. */
export function safeJobErrorText(text: string | null): string | null {
  if (text === null || text.trim() === '') {
    return null;
  }
  const cleaned = text.replace(LINK, REMOVED_LINK).replace(EMAIL_ADDRESS, REMOVED_ADDRESS);
  return cleaned.length <= SYSTEM_JOB_ERROR_MAX_LENGTH
    ? cleaned
    : `${cleaned.slice(0, SYSTEM_JOB_ERROR_MAX_LENGTH - 1)}…`;
}
