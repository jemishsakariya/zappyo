import { z } from 'zod';

/** Every id is a UUID version 7 string (decision 0013). */
export const IdSchema = z.uuid({ version: 'v7', message: 'Must be a valid id.' });

/** Route parameters of a path like `/v1/admin/things/{id}`. */
export const IdParamsSchema = z.object({ id: IdSchema });

export type Id = z.infer<typeof IdSchema>;
