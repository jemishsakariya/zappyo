import { formatDate } from '@zappyo/utilities';
import { ArrowRight } from 'lucide-react';
import type { JSX, ReactNode } from 'react';

/*
 * The status timeline (P6-AD-01; kyp/adminpanel/screens.md, submissions and inbox): every change of an
 * item, newest first, each with who made it, when, the value before and after, and the reason as written
 * (plain text, never HTML).
 *
 * It knows nothing about where the history is stored. A submission gives its status history rows; a
 * contact message or a game report gives the `STATUS`, `PRIORITY` and `RESOLUTION` kinds of its events
 * table, with `field` saying which (decision 0028 section 2). The screen maps them to `TimelineEntry` and
 * says how a value looks with `renderValue` (a `StatusBadge` for a status).
 */

/** One change in an item's history. */
export type TimelineEntry = {
  id: string;
  /** When it changed: the ISO time the API sends. */
  createdAt: string;
  /** Who changed it: an admin's name, or a word such as "The developer". `null` for the system. */
  actorName: string | null;
  /** What changed, for a history of several things: "Status", "Priority". Leave out when it holds one. */
  field?: string | undefined;
  /** The value before; `null` when there was none (the item was created). */
  fromValue: string | null;
  /** The value after; `null` when the change sets no value (a resolution written down). */
  toValue: string | null;
  /** Why, as the admin or the system wrote it. */
  reason: string | null;
};

type StatusTimelineProps<Entry extends TimelineEntry> = {
  /** Names the list for screen readers: "Status history". */
  label: string;
  /** Every change, in any order: the timeline shows the newest first. */
  entries: readonly Entry[];
  /** How a value looks; plain text when left out. */
  renderValue?: ((value: string, entry: Entry) => ReactNode) | undefined;
  /** Shown instead of the list when nothing has changed yet. */
  emptyText?: string | undefined;
};

/** "16 Dec 2026, 14:05", in the admin's own time zone. */
function changedAtText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/**
 * A copy of the entries, newest first. The API lists history oldest first, so two changes of the same
 * moment are reversed before sorting, and the later one stays on top.
 */
export function newestFirst<Entry extends TimelineEntry>(entries: readonly Entry[]): Entry[] {
  return [...entries]
    .reverse()
    .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
}

/** "Changed from Needs review to Approved": the values as they look, with the words for screen readers. */
function ChangeLine<Entry extends TimelineEntry>({
  entry,
  renderValue,
}: {
  entry: Entry;
  renderValue: (value: string, entry: Entry) => ReactNode;
}): JSX.Element {
  const { field, fromValue, toValue } = entry;
  return (
    <div className="flex flex-wrap items-center gap-2 text-body-sm">
      {field === undefined ? null : <span className="font-semibold text-ink">{field}:</span>}
      {fromValue === null ? null : (
        <>
          <span className="sr-only">changed from</span>
          {renderValue(fromValue, entry)}
          <ArrowRight aria-hidden="true" className="size-4 text-mute" />
        </>
      )}
      {toValue === null ? null : (
        <>
          <span className="sr-only">{fromValue === null ? 'set to' : 'to'}</span>
          {renderValue(toValue, entry)}
        </>
      )}
    </div>
  );
}

/** A value as plain text, the default look. */
function plainValue(value: string): ReactNode {
  return <span className="font-semibold text-ink">{value}</span>;
}

/**
 * The history of an item's status (and, for the inboxes, its priority and resolution). Reusable by the
 * submission review screen, the contact inbox and the game reports inbox.
 */
export function StatusTimeline<Entry extends TimelineEntry>({
  label,
  entries,
  renderValue = plainValue,
  emptyText = 'No changes yet.',
}: StatusTimelineProps<Entry>): JSX.Element {
  if (entries.length === 0) {
    return <p className="text-body-sm text-mute">{emptyText}</p>;
  }
  return (
    <ol aria-label={label} className="flex flex-col gap-5 border-s-2 border-line ps-5">
      {newestFirst(entries).map((entry) => (
        <li key={entry.id} className="relative flex flex-col gap-1.5">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -start-[1.6875rem] size-3 rounded-pill border-2 border-surf bg-mute"
          />
          <ChangeLine entry={entry} renderValue={renderValue} />
          <p className="text-meta text-mute">
            <span className="font-semibold text-ink">{entry.actorName ?? 'System'}</span>
            {' · '}
            <time dateTime={entry.createdAt}>{changedAtText(entry.createdAt)}</time>
          </p>
          {entry.reason === null ? null : (
            <p className="border-s-2 border-line ps-3 text-body-sm break-words whitespace-pre-wrap text-ink">
              {entry.reason}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
