'use client';

import type { AuditLogEntry } from '@zappyo/validation';
import type { JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { DrawerSection, FactList, InboxDrawer } from '@/components/inbox';

import { useAuditLog } from '../api/audit-logs.queries';
import { fieldLabel, jsonText } from '../lib/audit-diff';
import { actionLabel, entityTypeLabel } from '../lib/audit-log';

import { AuditDiffTable } from './audit-diff-table';
import { actorName, auditTimeText } from './audit-log.columns';

function EntryFacts({ entry }: { entry: AuditLogEntry }): JSX.Element {
  const admin = entry.admin;
  return (
    <FactList
      facts={[
        [
          'When',
          <time key="when" dateTime={entry.createdAt}>
            {auditTimeText(entry.createdAt)}
          </time>,
        ],
        ['Admin', admin === null ? actorName(entry) : `${admin.displayName} (${admin.email})`],
        [
          'Action',
          <span key="action">
            {actionLabel(entry.action)} <code className="text-meta text-mute">{entry.action}</code>
          </span>,
        ],
        ['Entity', entityTypeLabel(entry.entityType)],
        ['Entity id', entry.entityId ?? 'None'],
        ['Request id', entry.requestId ?? 'None'],
        ['Browser', entry.userAgent ?? 'Not recorded'],
      ]}
    />
  );
}

/** The entry's other facts (a reason, the names of changed secrets), as plain text. */
function EntryDetails({ details }: { details: AuditLogEntry['details'] }): JSX.Element | null {
  if (details === null) {
    return null;
  }
  const facts = Object.entries(details).map(
    ([key, value]) =>
      [
        fieldLabel(key),
        <span key={key} className="whitespace-pre-wrap">
          {jsonText(value)}
        </span>,
      ] as const,
  );
  if (facts.length === 0) {
    return null;
  }
  return (
    <DrawerSection title="Details">
      <FactList facts={facts} />
    </DrawerSection>
  );
}

/**
 * The drawer of one audit entry (P7-AD-06): who, what, when, the before and after values, the details and
 * the request id. Read only. No IP address is shown: the API stores only a hash and never returns it.
 */
export function AuditEntryDrawer({
  auditLogId,
  onClose,
}: {
  auditLogId: string | null;
  onClose: () => void;
}): JSX.Element {
  const query = useAuditLog(auditLogId);

  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the entry">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the entry"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const entry = query.data;
    body = (
      <div className="flex flex-col gap-4">
        <EntryFacts entry={entry} />
        <DrawerSection title="Before and after">
          <AuditDiffTable before={entry.before} after={entry.after} />
        </DrawerSection>
        <EntryDetails details={entry.details} />
      </div>
    );
  }

  return (
    <InboxDrawer
      open={auditLogId !== null}
      title={query.data?.summary ?? 'Audit entry'}
      onClose={onClose}
    >
      {body}
    </InboxDrawer>
  );
}
