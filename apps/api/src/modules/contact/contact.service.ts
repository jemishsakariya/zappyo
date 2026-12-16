/**
 * The contact form and the contact inbox (kyp/backend/api-design.md, contact; decision 0028 sections 2, 3
 * and 6; P6-BE-13).
 *
 * Rules:
 * - The form lists the inquiry types of the `contact` settings group, and a message must name one of them
 *   (`400` on `inquiryType` otherwise). The route checks the rate limit, the bot check and the
 *   `Idempotency-Key` before this service runs.
 * - A message is stored with a keyed hash of the IP address and the user agent, never the plain address.
 *   After the commit every staff address gets `staff-contact-received`, whose Reply-To is the visitor;
 *   an email that cannot be queued never fails the visitor's request.
 * - Staff change the status, the priority and the resolution, and add notes, with the `updatedAt` they
 *   loaded (`409 STALE_UPDATE`). Each change is one row of the message's history (`common/inbox`).
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  CONTACT_SUBMISSION_SORT_FIELDS,
  parseSort,
  type AdminContactSubmission,
  type AdminContactSubmissionListItem,
  type ContactConfig,
  type ContactSettings,
  type CreateContactMessageBody,
  type ListContactSubmissionsQuery,
  type UpdateInboxItemBody,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { planInboxUpdate, userAgentOf } from '../../common/inbox/index.js';
import type { Clock } from '../../common/time/clock.js';
import {
  inquiryTypeLabelOf,
  toAdminContactSubmission,
  toAdminContactSubmissionListItem,
} from './contact.mapper.js';
import type { ContactRepository, ContactSubmissionRow, Database } from './contact.repository.js';

export interface ContactService {
  config(): Promise<ContactConfig>;
  /** Stores a visitor's message and tells staff. */
  create(body: CreateContactMessageBody, context: RequestContext): Promise<void>;
  list(query: ListContactSubmissionsQuery): Promise<Page<AdminContactSubmissionListItem>>;
  get(contactSubmissionId: string): Promise<AdminContactSubmission>;
  update(
    actor: AdminSessionContext,
    contactSubmissionId: string,
    body: UpdateInboxItemBody,
  ): Promise<AdminContactSubmission>;
}

export interface ContactServiceDependencies {
  database: DatabaseClient;
  repository: ContactRepository;
  /** The `contact` settings group. */
  readContactSettings: () => Promise<ContactSettings>;
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  hashIp: IpHasher;
  clock: Clock;
  /** The admin panel's origin, for the link in the staff email. */
  adminOrigin: string;
}

const NOT_FOUND_MESSAGE = 'This message does not exist.';
const STALE_MESSAGE = 'Someone else changed this message. Reload and try again.';

/** The panel's contact inbox, with this message open (P6-AD-06). */
export function contactInboxUrl(adminOrigin: string, contactSubmissionId: string): string {
  const url = new URL('/inbox/contact', adminOrigin);
  url.searchParams.set('open', contactSubmissionId);
  return url.toString();
}

export function createContactService({
  database,
  repository,
  readContactSettings,
  notifier,
  hashIp,
  clock,
  adminOrigin,
}: ContactServiceDependencies): ContactService {
  async function load(
    client: Database,
    contactSubmissionId: string,
  ): Promise<ContactSubmissionRow> {
    const row = await repository.findById(client, contactSubmissionId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  return {
    async config() {
      const { inquiryTypes } = await readContactSettings();
      return { inquiryTypes };
    },

    async create(body, context) {
      const { inquiryTypes } = await readContactSettings();
      if (!inquiryTypes.some((type) => type.key === body.inquiryType)) {
        throw new ValidationError('VALIDATION_ERROR', 'Choose one of the listed topics.', [
          { path: 'inquiryType', message: 'Choose one of the listed topics.' },
        ]);
      }
      const created = await runInTransaction(database, async (transaction) =>
        repository.create(transaction, {
          name: body.name,
          email: body.email,
          subject: body.subject,
          message: body.message,
          inquiryType: body.inquiryType,
          ipHash: hashIp(context.ip),
          userAgent: userAgentOf(context.userAgent),
        }),
      );
      await notifier.notifyStaff(
        {
          template: 'staff-contact-received',
          dedupeKey: `contact:${created.id}`,
          variables: {
            name: body.name,
            email: body.email,
            subject: body.subject,
            inquiryTypeLabel: inquiryTypeLabelOf(body.inquiryType, inquiryTypes),
            message: body.message,
            inboxUrl: contactInboxUrl(adminOrigin, created.id),
          },
        },
        { requestId: context.requestId, replyTo: body.email },
      );
    },

    async list(query) {
      const { inquiryTypes } = await readContactSettings();
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            status: query.status,
            inquiryType: query.inquiryType,
            priority: query.priority,
            q: query.q,
            sort: parseSort(query.sort, CONTACT_SUBMISSION_SORT_FIELDS),
          },
          window,
        );
        return {
          items: items.map((row) => toAdminContactSubmissionListItem(row, inquiryTypes)),
          total,
        };
      });
    },

    async get(contactSubmissionId) {
      const { inquiryTypes } = await readContactSettings();
      return toAdminContactSubmission(await load(database, contactSubmissionId), inquiryTypes);
    },

    async update(actor, contactSubmissionId, { updatedAt, ...body }) {
      const { inquiryTypes } = await readContactSettings();
      const after = await runInTransaction(database, async (transaction) => {
        const before = await load(transaction, contactSubmissionId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const now = clock.now();
        const plan = planInboxUpdate(before, body, now);
        if (plan.events.length === 0) {
          return before;
        }
        const saved = await repository.update(
          transaction,
          contactSubmissionId,
          {
            ...plan.change,
            ...(plan.statusChanged ? { handledByAdminId: actor.adminUserId } : {}),
          },
          before.updatedAt,
          now,
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await repository.addEvents(
          transaction,
          contactSubmissionId,
          actor.adminUserId,
          plan.events,
          now,
        );
        return load(transaction, contactSubmissionId);
      });
      return toAdminContactSubmission(after, inquiryTypes);
    },
  };
}
