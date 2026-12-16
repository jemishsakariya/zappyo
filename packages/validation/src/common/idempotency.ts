import { z } from 'zod';

/**
 * The `Idempotency-Key` header a public form sends (decision 0028 section 4): a UUID the browser makes once
 * per form, so a retried request gets the first answer instead of creating a second row.
 */
export const IdempotencyKeySchema = z.uuid({ message: 'Send an Idempotency-Key header (a UUID).' });

/** The headers of a route that needs one. Header names arrive lowercase. */
export const IdempotencyKeyHeadersSchema = z.object({ 'idempotency-key': IdempotencyKeySchema });

export type IdempotencyKey = z.infer<typeof IdempotencyKeySchema>;
