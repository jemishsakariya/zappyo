/**
 * `send-email` (kyp/backend/jobs-and-worker.md, email queue): renders the template (`@zappyo/email-templates`)
 * and sends it, with the sender name and Reply-To the API put in the job from the `email` settings group.
 * The job id comes from `dedupeKey`, so the same email is never queued twice. The address is not logged.
 */
import { renderEmail } from '@zappyo/email-templates';
import { SEND_EMAIL } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const sendEmailJob = defineJob(SEND_EMAIL, async (payload, { email, logger }) => {
  const rendered = renderEmail(payload);
  await email.send({
    to: payload.to,
    ...rendered,
    ...(payload.fromName === undefined ? {} : { fromName: payload.fromName }),
    ...(payload.replyTo === undefined ? {} : { replyTo: payload.replyTo }),
  });
  logger.info({ template: payload.template, dedupeKey: payload.dedupeKey }, 'email sent');
});
