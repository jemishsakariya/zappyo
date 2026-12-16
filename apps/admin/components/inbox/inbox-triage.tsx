'use client';

import {
  InboxPrioritySchema,
  InboxStatusSchema,
  type InboxEvent,
  type InboxPriority,
  type InboxStatus,
  type UpdateInboxItemBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';

import { AppForm, SelectField, TextareaField, useAppForm } from '@/components/form';
import { NotesThread } from '@/components/notes-thread';
import { StatusBadge } from '@/components/status-badge';
import { StatusTimeline } from '@/components/status-timeline';

import { DrawerSection } from './inbox-drawer';
import {
  INBOX_PRIORITY_OPTIONS,
  INBOX_STATUS_OPTIONS,
  inboxNotesOf,
  inboxTimelineOf,
  type InboxTimelineEntry,
} from './inbox-list';

/*
 * The part of a contact message's or game report's drawer that staff work in (P6-AD-06, P6-AD-07): the
 * status, the priority and the resolution, saved together; the internal notes; and the history. Every
 * change is one `PATCH` with the `updatedAt` last loaded (BE-0028), so a change someone else made in
 * between opens the stale-update dialog.
 */

/** The longest note or resolution the API takes (`UpdateInboxItemBodySchema`). */
export const INBOX_TEXT_LIMIT = 5_000;

/** What the triage needs of an item, whichever inbox it is in. */
export type InboxItemState = {
  status: InboxStatus;
  priority: InboxPriority;
  resolution: string;
  updatedAt: string;
  events: readonly InboxEvent[];
};

const TriageFormSchema = z.object({
  status: InboxStatusSchema,
  priority: InboxPrioritySchema,
  resolution: z.string().trim().max(INBOX_TEXT_LIMIT, 'Use at most 5,000 characters.'),
  /** Sent as the note of a status change: its reason in the history. */
  reason: z.string().trim().max(INBOX_TEXT_LIMIT, 'Use at most 5,000 characters.'),
});
type TriageValues = z.input<typeof TriageFormSchema>;
type TriageOutput = z.output<typeof TriageFormSchema>;

const FIELD_LABELS = {
  status: 'Status',
  priority: 'Priority',
  resolution: 'Resolution',
  reason: 'Reason for the status change',
};

function valuesOf(item: InboxItemState): TriageValues {
  return {
    status: item.status,
    priority: item.priority,
    resolution: item.resolution,
    reason: '',
  };
}

/**
 * The `PATCH` body for what changed, or `null` when nothing did. A reason goes with a status change only
 * (BE-0028: a note sent with a status change is its reason).
 */
export function triageBody(item: InboxItemState, values: TriageOutput): UpdateInboxItemBody | null {
  const statusChanged = values.status !== item.status;
  const body: UpdateInboxItemBody = {
    updatedAt: item.updatedAt,
    ...(statusChanged ? { status: values.status } : {}),
    ...(values.priority === item.priority ? {} : { priority: values.priority }),
    ...(values.resolution === item.resolution ? {} : { resolution: values.resolution }),
    ...(statusChanged && values.reason !== '' ? { note: values.reason } : {}),
  };
  return Object.keys(body).length === 1 ? null : body;
}

/** The reason box, shown only while the status is being changed. */
function ReasonField({ loadedStatus }: { loadedStatus: InboxStatus }): JSX.Element | null {
  const status = useWatch<TriageValues, 'status'>({ name: 'status' });
  if (status === loadedStatus) {
    return null;
  }
  return (
    <TextareaField<TriageValues>
      name="reason"
      label="Reason for the status change"
      rows={2}
      hint="Optional. Shown with the change in the history."
    />
  );
}

type InboxTriageProps = {
  item: InboxItemState;
  /** "message" or "report", in the texts. */
  noun: string;
  /** Saves a change; resolves with the item as saved, once the cache holds it. */
  onUpdate: (body: UpdateInboxItemBody) => Promise<InboxItemState>;
  /** Reads the item again past the cache, after a stale save. */
  onReloadLatest: () => Promise<InboxItemState>;
};

function TriageForm({ item, noun, onUpdate, onReloadLatest }: InboxTriageProps): JSX.Element {
  const form = useAppForm(TriageFormSchema, valuesOf(item));
  return (
    <AppForm
      form={form}
      label={`Status and priority of the ${noun}`}
      savedMessage="Changes saved"
      fieldLabels={FIELD_LABELS}
      className="max-w-none gap-4"
      onSave={async (values) => {
        const body = triageBody(item, values);
        if (body === null) {
          return valuesOf(item);
        }
        return valuesOf(await onUpdate(body));
      }}
      onReloadLatest={async () => {
        form.reset(valuesOf(await onReloadLatest()));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField<TriageValues> name="status" label="Status" options={INBOX_STATUS_OPTIONS} />
        <SelectField<TriageValues>
          name="priority"
          label="Priority"
          options={INBOX_PRIORITY_OPTIONS}
        />
      </div>
      <ReasonField loadedStatus={item.status} />
      <TextareaField<TriageValues>
        name="resolution"
        label="Resolution"
        rows={3}
        hint={`What was done about the ${noun}. Staff only.`}
      />
    </AppForm>
  );
}

/** A status or priority as its badge in the history; any other value as text. */
function timelineValue(value: string, entry: InboxTimelineEntry): JSX.Element {
  return <StatusBadge kind={entry.kind === 'PRIORITY' ? 'priority' : 'inbox'} status={value} />;
}

/**
 * Status and priority, internal notes and history of one inbox item. Notes are saved at once, each its own
 * `PATCH`; the triage form keeps its unsaved changes meanwhile and sends the newest `updatedAt`.
 */
export function InboxTriage({
  item,
  noun,
  onUpdate,
  onReloadLatest,
}: InboxTriageProps): JSX.Element {
  return (
    <>
      <DrawerSection title="Status and priority">
        <TriageForm item={item} noun={noun} onUpdate={onUpdate} onReloadLatest={onReloadLatest} />
      </DrawerSection>
      <DrawerSection title="Internal notes">
        <NotesThread
          label="Internal notes"
          notes={inboxNotesOf(item.events)}
          maxLength={INBOX_TEXT_LIMIT}
          emptyText="No notes yet. Notes are for staff only."
          onAdd={async (message) => {
            await onUpdate({ note: message, updatedAt: item.updatedAt });
          }}
        />
      </DrawerSection>
      <DrawerSection title="History">
        <StatusTimeline
          label="History"
          entries={inboxTimelineOf(item.events)}
          renderValue={timelineValue}
          emptyText="Nothing has changed since it arrived."
        />
      </DrawerSection>
    </>
  );
}
