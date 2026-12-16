import type { AdminBuild } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import type { JSX } from 'react';

import { STAGE_TEXT } from '../lib/build-status';

/** A log line's time: "12 Dec 2026, 10:04:12". */
function timeOf(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'medium' }) ?? iso;
}

/**
 * The build's processing log (kyp/backend/game-pipeline.md section 5): time, stage and message. A
 * submission file's scan log has the same lines (P6-AD-03); `label` names the list when a page has several.
 */
export function BuildLog({
  entries,
  label = 'Processing log',
}: {
  entries: AdminBuild['processingLog'];
  label?: string;
}): JSX.Element {
  if (entries.length === 0) {
    return <p className="text-body-sm text-mute">Nothing has been logged yet.</p>;
  }
  return (
    <ol aria-label={label} className="flex flex-col gap-1 font-mono text-meta">
      {entries.map((entry, index) => (
        // The log only grows, so a line's place is its identity.
        <li key={`${entry.at}-${String(index)}`} className="grid grid-cols-[auto_auto_1fr] gap-x-3">
          <time dateTime={entry.at} className="text-mute">
            {timeOf(entry.at)}
          </time>
          <span className="text-mute">{entry.stage === null ? '—' : STAGE_TEXT[entry.stage]}</span>
          <span className="break-words text-ink">{entry.message}</span>
        </li>
      ))}
    </ol>
  );
}
