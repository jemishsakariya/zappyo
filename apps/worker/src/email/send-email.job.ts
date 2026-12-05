/**
 * `send-email` (kyp/backend/jobs-and-worker.md, email queue): renders the template and sends it. The job id
 * comes from `dedupeKey`, so the same email is never queued twice. The address is not logged.
 */
import { SEND_EMAIL } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { renderEmail } from './templates/index.js';

export const sendEmailJob = defineJob(SEND_EMAIL, async (payload, { email, logger }) => {
  const rendered = renderEmail(payload);
  await email.send({ to: payload.to, ...rendered });
  logger.info({ template: payload.template, dedupeKey: payload.dedupeKey }, 'email sent');
});
