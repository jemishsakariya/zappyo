'use client';

import { Mail } from 'lucide-react';
import { useMemo, useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { INBOX_PRIORITY_FILTER, INBOX_STATUS_FILTER } from '@/components/inbox';
import { PageHeader } from '@/components/layout/page-header';
import { useOpenItem } from '@/hooks/use-open-item';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useContactSubmissions } from '../api/contact.queries';
import { ContactInboxQuerySchema, contactListQuery } from '../lib/contact-inbox';

import { contactColumns } from './contact.columns';
import { ContactMessageDrawer } from './contact-message-drawer';

/**
 * `/inbox/contact` (P6-AD-06; kyp/adminpanel/screens.md, Inbox): the messages of the website's contact
 * form, open ones first by default, filtered, searched and paged on the server. A message opens in a
 * drawer named in the URL (`?open={id}`), which is where the staff email links to.
 */
export function ContactInboxScreen(): JSX.Element {
  const state = useUrlTableState(ContactInboxQuerySchema);
  const query = useContactSubmissions(contactListQuery(state.params));
  const { openId, open, close } = useOpenItem();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(() => contactColumns(open), [open]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Contact messages"
        headingRef={heading}
        description="Messages sent with the website’s contact form. Open one to read it, set its status and priority, and leave notes for the team."
      />
      <DataTable
        label="Contact messages"
        subject="the contact messages"
        columns={columns}
        query={query}
        state={state}
        getRowId={(message) => message.id}
        getRowLabel={(message) => message.subject}
        searchLabel="Search by name, email or subject"
        filters={[INBOX_STATUS_FILTER, INBOX_PRIORITY_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<Mail />}
        emptyTitle="No open messages"
        emptyHint="Messages sent with the contact form appear here until they are resolved or dismissed."
      />
      <ContactMessageDrawer contactSubmissionId={openId} onClose={close} />
    </div>
  );
}
