'use client';

import type { AuditLogListItem } from '@zappyo/validation';
import { ScrollText, X } from 'lucide-react';
import { useId, useMemo, useRef, useState, type JSX } from 'react';

import { Button, Field, Input } from '@zappyo/ui';

import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { DateRangePicker } from '@/components/pickers/date-range-picker';
import { useOpenItem } from '@/hooks/use-open-item';
import { useUrlDateRange } from '@/hooks/use-url-date-range';
import { useUrlTableState, type UrlTableState } from '@/hooks/use-url-table-state';

import { useAuditLogs } from '../api/audit-logs.queries';
import {
  AUDIT_ACTION_FILTER,
  AUDIT_ENTITY_FILTER,
  AuditLogUrlSchema,
  auditListQuery,
  type AuditLogUrl,
} from '../lib/audit-log';

import { auditLogColumns } from './audit-log.columns';
import { AuditEntryDrawer } from './audit-entry-drawer';

type AuditState = UrlTableState<AuditLogUrl>;

/** The entity id search: sent with Enter or Find, so a half-typed id asks nothing. */
function EntityIdSearch({ state }: { state: AuditState }): JSX.Element {
  const id = useId();
  const applied = state.params.entityId ?? '';
  const [draft, setDraft] = useState(applied);
  const [shown, setShown] = useState(applied);
  if (shown !== applied) {
    setShown(applied);
    setDraft(applied);
  }
  return (
    <form
      role="search"
      aria-label="Find an entity"
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = draft.trim();
        setShown(text);
        state.setFilter('entityId', text === '' ? null : text);
      }}
    >
      <Field htmlFor={id} label="Entity id" hint="A game’s id, a settings group’s name…">
        <Input
          id={id}
          value={draft}
          maxLength={100}
          className="w-72"
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" variant="soft">
        Find
      </Button>
    </form>
  );
}

/** "Admin: Ana Admin" with a remove button, while the log shows one admin's entries. */
function AdminChip({
  state,
  rows,
}: {
  state: AuditState;
  rows: readonly AuditLogListItem[];
}): JSX.Element | null {
  const adminUserId = state.params.adminUserId;
  if (adminUserId === undefined) {
    return null;
  }
  const admin = rows.find((row) => row.admin?.id === adminUserId)?.admin;
  return (
    <span className="inline-flex h-10 items-center gap-1 self-start rounded-pill bg-surf2 ps-3 text-body-sm">
      <span>Admin: {admin?.displayName ?? 'the chosen admin'}</span>
      <Button
        type="button"
        size="sm"
        aria-label="Remove the admin filter"
        onClick={() => {
          state.setFilter('adminUserId', null);
        }}
      >
        <X aria-hidden="true" className="size-4" />
      </Button>
    </span>
  );
}

/**
 * `/system/audit-log` (P7-AD-06; kyp/adminpanel/screens.md, System): who did what and when, newest first,
 * for a date range, narrowed by admin (an admin's name in a row), action, entity type and entity id, all in
 * the URL. An entry opens in a drawer named in the URL (`?open={id}`). Read only.
 */
export function AuditLogScreen(): JSX.Element {
  const state = useUrlTableState(AuditLogUrlSchema);
  const dates = useUrlDateRange();
  const query = useAuditLogs(auditListQuery(state.params, dates.range));
  const { openId, open, close } = useOpenItem();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(
    () =>
      auditLogColumns({
        onOpen: open,
        onAdmin: (adminUserId) => {
          state.setFilter('adminUserId', adminUserId);
        },
      }),
    [open, state],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit log"
        headingRef={heading}
        description="Who did what in the panel, and when. Entries cannot be changed or deleted. Open one to see the values before and after."
      />
      <div className="flex flex-col gap-4">
        <DateRangePicker state={dates} legend="Dates of the entries" />
        <EntityIdSearch state={state} />
        <AdminChip state={state} rows={query.data?.data ?? []} />
      </div>
      <DataTable
        label="Audit log"
        subject="the audit log"
        columns={columns}
        query={query}
        state={state}
        getRowId={(entry) => entry.id}
        getRowLabel={(entry) => entry.summary}
        filters={[AUDIT_ACTION_FILTER, AUDIT_ENTITY_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<ScrollText />}
        emptyTitle="No entries for these dates"
        emptyHint="Actions taken in the panel appear here. Choose a longer period to see older ones."
      />
      <AuditEntryDrawer auditLogId={openId} onClose={close} />
    </div>
  );
}
