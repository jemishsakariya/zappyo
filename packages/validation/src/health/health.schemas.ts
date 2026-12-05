import { z } from 'zod';

/** `GET /health/live`: the process is running. */
export const LivenessSchema = z.object({ status: z.literal('ok') });

/** `GET /health/ready`: whether each dependency answers. Sent with 200 when all do, 503 otherwise. */
export const ReadinessSchema = z.object({
  status: z.enum(['ok', 'unavailable']),
  dependencies: z.record(z.string(), z.enum(['ok', 'down'])),
});

export type Liveness = z.infer<typeof LivenessSchema>;
export type ReadinessBody = z.infer<typeof ReadinessSchema>;
