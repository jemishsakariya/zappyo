/**
 * Hands emails to the worker (kyp/backend/jobs-and-worker.md section 4). The API never talks to the mail
 * server: it queues a `send-email` job and the worker renders and sends it, with retries. The same
 * `dedupeKey` is never queued twice, so a retried request does not send the email again.
 */
import { SEND_EMAIL, type SendEmailPayload } from '@zappyo/validation';

import type { JobProducer } from '../queues/job-producer.js';

export interface EmailOutbox {
  /** Queue one email. Fails with `503 SERVICE_UNAVAILABLE` when the queue cannot be reached. */
  send(email: SendEmailPayload, options: { requestId: string | null }): Promise<void>;
}

export function createQueueEmailOutbox(jobs: JobProducer): EmailOutbox {
  return {
    async send(email, options) {
      await jobs.enqueue(SEND_EMAIL, email, options);
    },
  };
}
