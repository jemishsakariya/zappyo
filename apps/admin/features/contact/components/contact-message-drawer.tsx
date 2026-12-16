'use client';

import type { AdminContactSubmission } from '@zappyo/validation';
import { Mail } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { DrawerSection, FactList, InboxDrawer, InboxTriage, VisitorText } from '@/components/inbox';
import { StatusBadge } from '@/components/status-badge';

import {
  useContactSubmission,
  useFetchLatestContactSubmission,
  useUpdateContactSubmission,
} from '../api/contact.queries';
import { replyMailto } from '../lib/contact-inbox';

import { receivedText } from './contact.columns';

/** The message as the visitor sent it, with "Reply by email". */
function MessageSection({ message }: { message: AdminContactSubmission }): JSX.Element {
  return (
    <DrawerSection title="Message">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="inbox" status={message.status} />
        <StatusBadge kind="priority" status={message.priority} />
      </div>
      <FactList
        facts={[
          ['From', message.name],
          ['Email', message.email],
          ['Inquiry type', message.inquiryTypeLabel],
          [
            'Received',
            <time key="received" dateTime={message.createdAt}>
              {receivedText(message.createdAt)}
            </time>,
          ],
          ['Handled by', message.handledBy?.displayName ?? 'Nobody yet'],
        ]}
      />
      <VisitorText text={message.message} emptyText="No message." />
      <div className="flex flex-col gap-1">
        <Button asChild variant="soft" size="sm" className="self-start">
          <a href={replyMailto(message.email, message.subject)}>
            <Mail aria-hidden="true" />
            Reply by email
          </a>
        </Button>
        <p className="text-meta text-mute">
          Opens your own mail app with the address filled in. Replies are not sent from the panel.
        </p>
      </div>
    </DrawerSection>
  );
}

/**
 * The drawer of one contact message (P6-AD-06): the message, its status, priority and resolution, the
 * internal notes and the history. `contactSubmissionId` comes from `?open=` in the URL.
 */
export function ContactMessageDrawer({
  contactSubmissionId,
  onClose,
}: {
  contactSubmissionId: string | null;
  onClose: () => void;
}): JSX.Element {
  const query = useContactSubmission(contactSubmissionId);
  const update = useUpdateContactSubmission();
  const fetchLatest = useFetchLatestContactSubmission();

  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the message">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the message"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const message = query.data;
    body = (
      <div className="flex flex-col gap-4">
        <MessageSection message={message} />
        <InboxTriage
          key={message.id}
          item={message}
          noun="message"
          onUpdate={(changes) =>
            update.mutateAsync({ contactSubmissionId: message.id, body: changes })
          }
          onReloadLatest={() => fetchLatest(message.id)}
        />
      </div>
    );
  }

  return (
    <InboxDrawer
      open={contactSubmissionId !== null}
      title={query.data?.subject ?? 'Message'}
      onClose={onClose}
    >
      {body}
    </InboxDrawer>
  );
}
