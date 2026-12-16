/**
 * Reads the emails the local mail catcher (Mailpit, docker-compose.yml) received, through its web API:
 * `GET /api/v1/search` finds the messages to one address and `GET /api/v1/message/{ID}` gives one in full.
 * Each test sends to its own random address, so tests never see each other's emails.
 */
import { randomUUID } from 'node:crypto';

import { inject } from 'vitest';
import { z } from 'zod';

const SearchSchema = z.object({
  messages: z.array(z.object({ ID: z.string() })),
});

const MessageSchema = z.object({
  Subject: z.string(),
  Text: z.string(),
  HTML: z.string(),
  From: z.object({ Address: z.string(), Name: z.string() }),
  To: z.array(z.object({ Address: z.string() })),
  ReplyTo: z
    .array(z.object({ Address: z.string() }))
    .nullable()
    .default([]),
});

export type CaughtEmail = z.infer<typeof MessageSchema>;

/** A fresh address at a reserved test domain, so a stray email can never reach a person. */
export function uniqueTestAddress(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Mailpit answered ${response.status} for ${new URL(url).pathname}.`);
  }
  return response.json();
}

/** Waits until Mailpit holds `count` emails to `address` (5 seconds at most) and returns them. */
export async function waitForEmailsTo(
  address: string,
  { count = 1, timeoutMs = 5_000 }: { count?: number; timeoutMs?: number } = {},
): Promise<CaughtEmail[]> {
  const apiUrl = inject('mailpit').apiUrl;
  const query = encodeURIComponent(`to:"${address}"`);
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { messages } = SearchSchema.parse(
      await getJson(`${apiUrl}/api/v1/search?query=${query}`),
    );
    if (messages.length >= count || Date.now() > deadline) {
      return Promise.all(
        messages.map(async ({ ID }) =>
          MessageSchema.parse(await getJson(`${apiUrl}/api/v1/message/${ID}`)),
        ),
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
