'use client';

import { formatDate } from '@zappyo/utilities';
import { useRef, useState, type JSX } from 'react';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Switch } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { useLatestAuditEntry } from '@/features/audit-logs';
import { useCan } from '@/hooks/use-can';
import { ApiError, isApiError } from '@/services/api-error';

import {
  useFeaturesSettings,
  useFetchLatestFeaturesSettings,
  useSaveFeaturesSettings,
} from '../api/settings.queries';
import {
  flagRowsOf,
  switchFlagBody,
  type FeaturesSettingsGroup,
  type FlagRow,
} from '../lib/feature-flags';

import { GroupBody } from './settings-group-body';

/** "17 Dec 2026, 10:05", in the admin's own time zone. */
function changedText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/**
 * When the flags last changed, and by whom for an admin who may read the audit log. A group keeps one
 * `updatedAt` for all its flags, so the line is about the group. A failed audit read leaves out the name.
 */
function LastChange({ updatedAt }: { updatedAt: string | null }): JSX.Element {
  const mayReadAudit = useCan('audit-logs.view');
  const latest = useLatestAuditEntry(
    { action: 'settings.updated', entityType: 'settings', entityId: 'features' },
    mayReadAudit && updatedAt !== null,
  );
  if (updatedAt === null) {
    return (
      <p className="text-body-sm text-mute">Never changed: every feature is as it was installed.</p>
    );
  }
  const who = latest.data?.admin?.displayName;
  return (
    <p className="text-body-sm text-mute">
      Last changed <time dateTime={updatedAt}>{changedText(updatedAt)}</time>
      {who === undefined ? '' : ` by ${who}`}.
    </p>
  );
}

/** A switch the admin asked for, waiting for its confirm dialog. */
type PendingSwitch = { row: FlagRow; isOn: boolean };

function FlagItem({
  row,
  onSwitch,
}: {
  row: FlagRow;
  onSwitch: (row: FlagRow, isOn: boolean, opener: HTMLButtonElement | null) => void;
}): JSX.Element {
  const labelId = `flag-${row.key}`;
  const switchButton = useRef<HTMLButtonElement>(null);
  let stateText = 'Unknown value';
  if (row.isOn !== null) {
    stateText = row.isOn ? 'On' : 'Off';
  }
  return (
    <li className="flex items-start justify-between gap-4 border-b border-line py-4 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={labelId} className="text-title-small break-words">
          {row.label}
        </h2>
        <p className="text-body-sm text-mute">{row.description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-body-sm font-semibold" aria-hidden="true">
          {stateText}
        </span>
        {row.isKnown && row.isOn !== null ? (
          <Switch
            ref={switchButton}
            checked={row.isOn}
            aria-labelledby={labelId}
            onCheckedChange={(isOn) => {
              // A switch moves only after the confirm dialog: `isOn` is what was asked for.
              onSwitch(row, isOn, switchButton.current);
            }}
          />
        ) : (
          <span className="sr-only">{stateText}, cannot be changed here</span>
        )}
      </div>
    </li>
  );
}

/** The list of flags, from the version it loaded; each switch asks first and saves the whole group. */
function FlagList({ loaded }: { loaded: FeaturesSettingsGroup }): JSX.Element {
  const [pending, setPending] = useState<PendingSwitch | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const save = useSaveFeaturesSettings();
  const fetchLatest = useFetchLatestFeaturesSettings();
  const rows = flagRowsOf(loaded.values);
  const verb = pending?.isOn === true ? 'on' : 'off';

  return (
    <section aria-label="Feature flags" className="flex flex-col gap-2">
      <LastChange updatedAt={loaded.updatedAt} />
      <ul className="rounded-lg border border-line bg-surf px-4">
        {rows.map((row) => (
          <FlagItem
            key={row.key}
            row={row}
            onSwitch={(chosen, isOn, button) => {
              opener.current = button;
              setPending({ row: chosen, isOn });
            }}
          />
        ))}
      </ul>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null);
          }
        }}
        title={`Turn ${pending?.row.label ?? ''} ${verb}?`}
        description={
          pending?.isOn === true
            ? 'The feature shows on the website again within a few seconds.'
            : 'The feature disappears from the website within a few seconds and its requests are refused until you turn it back on.'
        }
        confirmLabel={`Turn ${pending?.row.label ?? ''} ${verb}`}
        tone={pending?.isOn === true ? 'default' : 'danger'}
        returnFocusTo={opener}
        onConfirm={async () => {
          if (pending === null) {
            return;
          }
          try {
            await save.mutateAsync(switchFlagBody(loaded, pending.row.key, pending.isOn));
          } catch (error) {
            if (isApiError(error, 'STALE_UPDATE')) {
              await fetchLatest();
              throw new ApiError({
                status: error.status,
                code: error.code,
                message:
                  'Someone else changed the flags while you were here. The list now shows their version: check it and try again.',
                requestId: error.requestId,
              });
            }
            throw error;
          }
        }}
      />
    </section>
  );
}

/** `/system/feature-flags` (P7-AD-08; decision 0030 section 7). */
export function FeatureFlagsScreen(): JSX.Element {
  const query = useFeaturesSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Feature flags"
        description="Switch website features on and off without a new release. Registration and developer submissions have their own switches in Settings."
      />
      <GroupBody
        query={query}
        subject="the feature flags"
        fields={3}
        render={(loaded) => <FlagList loaded={loaded} />}
      />
    </div>
  );
}
