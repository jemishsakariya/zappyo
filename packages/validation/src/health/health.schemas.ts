import { z } from 'zod';

/** `GET /health/live`: the process is running. */
export const LivenessSchema = z.object({ status: z.literal('ok') });

export type Liveness = z.infer<typeof LivenessSchema>;
