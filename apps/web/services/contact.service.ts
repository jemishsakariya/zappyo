import {
  ContactConfigSchema,
  ContactMessageSentSchema,
  dataOf,
  type ContactConfig,
  type CreateContactMessageBody,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

/*
 * The contact form (`/v1/contact…`, backend P6-BE-13): its inquiry types, read on the server, and sending a
 * message, from the browser.
 */

const ContactConfigResponseSchema = dataOf(ContactConfigSchema);
const ContactMessageSentResponseSchema = dataOf(ContactMessageSentSchema);

/**
 * The inquiry types the form lists, in the admins' order (the `contact` settings group). Cached under
 * `settings`, which every settings save refreshes.
 */
export async function getContactConfig(): Promise<ContactConfig> {
  const response = await apiRequest('/v1/contact/config', {
    schema: ContactConfigResponseSchema,
    cache: { tags: [cacheTags.settings()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}

/**
 * Sends a message to the team. `idempotencyKey` stays the same while the same message is retried, so it
 * is stored once (decision 0028 section 4).
 */
export async function sendContactMessage(
  body: CreateContactMessageBody,
  idempotencyKey: string,
): Promise<void> {
  await apiRequest('/v1/contact', {
    schema: ContactMessageSentResponseSchema,
    method: 'POST',
    body,
    idempotencyKey,
  });
}
