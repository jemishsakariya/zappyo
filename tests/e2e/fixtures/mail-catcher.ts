/**
 * The emails the scenarios send, read back from the local mail catcher (Mailpit, docker-compose.yml) through
 * its web API (P6-PL-04): `GET /api/v1/search` finds the messages to one address, `GET /api/v1/message/{ID}`
 * gives one in full. Each test sends to its own random address at a reserved test domain, so the five browser
 * projects never see each other's emails and no email can reach a person.
 */
import { randomUUID } from 'node:crypto';

import { requiredEnv } from '@admin-tests/test-env';
import { z } from 'zod';

const SearchSchema = z.object({
  messages: z.array(z.object({ ID: z.string() })),
});

const MessageSchema = z.object({
  Subject: z.string(),
  Text: z.string(),
  HTML: z.string(),
  To: z.array(z.object({ Address: z.string() })),
});

export type CaughtEmail = z.infer<typeof MessageSchema>;

/** How long a scenario waits for an email: the worker sends it from a queue after the request commits. */
const EMAIL_TIMEOUT_MS = 30_000;

/** A fresh address at a reserved test domain (`.test` never resolves). */
export function uniqueTestAddress(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${requiredEnv('MAILPIT_URL')}${path}`);
  if (!response.ok) {
    throw new Error(`The mail catcher answered ${String(response.status)} for ${path}.`);
  }
  return response.json();
}

/** The emails to `address` the mail catcher holds now whose subject contains `subject` (when given), oldest first. */
export async function caughtEmails(address: string, subject?: string): Promise<CaughtEmail[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const { messages } = SearchSchema.parse(await getJson(`/api/v1/search?query=${query}`));
  const emails = await Promise.all(
    messages.map(async ({ ID }) => MessageSchema.parse(await getJson(`/api/v1/message/${ID}`))),
  );
  return emails
    .filter((email) => subject === undefined || email.Subject.includes(subject))
    .reverse();
}

/**
 * Waits until the mail catcher holds at least `count` emails to `address` whose subject contains `subject`
 * (when given), and returns them, oldest first.
 */
export async function waitForEmails(
  address: string,
  { count = 1, subject }: { count?: number; subject?: string } = {},
): Promise<CaughtEmail[]> {
  const deadline = Date.now() + EMAIL_TIMEOUT_MS;
  for (;;) {
    const matching = await caughtEmails(address, subject);
    if (matching.length >= count) {
      return matching;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Expected ${String(count)} email(s) to ${address}${subject === undefined ? '' : ` about "${subject}"`}, found ${String(matching.length)}.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** The one link in an email's text that starts with `prefix` (such as the website's verify page). */
export function linkIn(email: CaughtEmail, prefix: string): string {
  const links = email.Text.match(/https?:\/\/\S+/g) ?? [];
  const link = links.find((candidate) => candidate.startsWith(prefix));
  if (link === undefined) {
    throw new Error(`The email "${email.Subject}" has no link starting with ${prefix}.`);
  }
  return link;
}
