'use client';

import {
  ExternalCheckFailureSchema,
  ExternalCheckStatusSchema,
  HttpsUrlSchema,
  type AdminGame,
  type ExternalCheckFailure,
  type ExternalSource,
} from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import { Check, CircleDashed, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { z } from 'zod';

import { Button } from '@zappyo/ui';

import { AppForm, FormSection, TextField, useAppForm } from '@/components/form';
import { useAdminSession } from '@/components/providers/session-provider';
import { can } from '@/lib/permissions';
import { routes } from '@/lib/routes';
import { ApiError, isApiError } from '@/services/api-error';

import { useCheckExternalUrl, useFetchLatestGame } from '../api/games.queries';
import { externalFailureText } from '../lib/game-configuration';
import { EXTERNAL_CHECK_LABELS, failedChecksText } from '../lib/game-labels';

const ExternalUrlFormSchema = z.object({ externalUrl: HttpsUrlSchema });
type ExternalUrlValues = z.input<typeof ExternalUrlFormSchema>;

/** The checklist of an external address, in the order the API checks it. */
const CHECK_LINES: readonly { label: string; failures: readonly ExternalCheckFailure[] }[] = [
  { label: 'Uses HTTPS', failures: ['NOT_HTTPS'] },
  {
    label: 'The domain is on the allowed list',
    failures: ['DOMAIN_NOT_ALLOWED', 'PRIVATE_ADDRESS'],
  },
  {
    label: 'The page answers',
    failures: ['UNREACHABLE', 'TOO_MANY_REDIRECTS', 'BAD_STATUS', 'NOT_HTML'],
  },
  { label: 'The page allows being embedded', failures: ['EMBEDDING_REFUSED'] },
];

export type CheckLine = {
  label: string;
  result: 'passed' | 'failed' | 'not checked';
  /** Why it failed. */
  message?: string | undefined;
};

/**
 * One line per check for a result: the lines before the failed one passed, the failed one says why, and
 * the checks after it were not made. A passed result passes every line.
 */
export function checkLinesOf(
  failure: ExternalCheckFailure | null,
  reason: string | null,
): CheckLine[] {
  const failedAt =
    failure === null ? -1 : CHECK_LINES.findIndex((line) => line.failures.includes(failure));
  return CHECK_LINES.map((line, index) => {
    if (failure === null || index < failedAt) {
      return { label: line.label, result: 'passed' };
    }
    if (index === failedAt) {
      return { label: line.label, result: 'failed', message: externalFailureText(failure, reason) };
    }
    return { label: line.label, result: 'not checked' };
  });
}

const RefusedDetailsSchema = z.object({
  externalCheckStatus: ExternalCheckStatusSchema,
  failure: ExternalCheckFailureSchema.nullable(),
});

/**
 * A published game keeps its address when a new one fails (`422 EXTERNAL_URL_INVALID`): that belongs on
 * the address field, with the reason the new one failed.
 */
export function refusedAddressAsFieldError(error: unknown): unknown {
  if (!isApiError(error, 'EXTERNAL_URL_INVALID')) {
    return error;
  }
  const details = RefusedDetailsSchema.safeParse(error.details);
  const why =
    details.success && details.data.failure !== null
      ? externalFailureText(details.data.failure, null)
      : error.message;
  return new ApiError({
    status: error.status,
    code: 'VALIDATION_ERROR',
    message: error.message,
    requestId: error.requestId,
    details: [
      {
        path: 'body.externalUrl',
        message: `The game keeps its current address, because the new one failed: ${why}`,
      },
    ],
  });
}

const LINE_ICONS = { passed: Check, failed: X, 'not checked': CircleDashed } as const;
const LINE_COLOURS = { passed: 'text-success', failed: 'text-danger', 'not checked': 'text-mute' };

function CheckList({ lines }: { lines: readonly CheckLine[] }): JSX.Element {
  return (
    <ul aria-label="Address checks" className="flex flex-col gap-2 text-body-sm">
      {lines.map((line) => {
        const Icon = LINE_ICONS[line.result];
        return (
          <li key={line.label} className="flex items-start gap-2">
            <Icon
              aria-hidden="true"
              className={`mt-0.5 size-4 shrink-0 ${LINE_COLOURS[line.result]}`}
            />
            <span>
              {line.label}: {line.result}
              {line.message === undefined ? null : (
                <span className="block text-mute">{line.message}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The saved result of the address: its status, reason and when it was checked. */
function SavedCheck({ game }: { game: AdminGame }): JSX.Element {
  if (game.externalCheckStatus === null) {
    return <p className="text-body-sm text-mute">Not checked yet.</p>;
  }
  const failed = failedChecksText(game.externalCheckFailures);
  const checkedAt =
    game.externalCheckedAt === null
      ? null
      : formatDate(game.externalCheckedAt, {
          locale: 'en-GB',
          dateStyle: 'medium',
          timeStyle: 'short',
        });
  return (
    <p className="text-body-sm">
      Last check: {EXTERNAL_CHECK_LABELS[game.externalCheckStatus]}
      {checkedAt === null ? null : `, ${checkedAt}`}.
      {game.externalCheckReason === null ? null : (
        <span className="block text-mute">{game.externalCheckReason}</span>
      )}
      {failed === null ? null : <span className="block font-semibold text-danger">{failed}</span>}
    </p>
  );
}

type ExternalUrlCheckProps = {
  game: AdminGame;
  canEdit: boolean;
  /** The game's version the tab loaded or last saved: every game edit of the tab sends it. */
  updatedAt: string;
  onSaved: (updatedAt: string) => void;
};

/**
 * An external game's address (kyp/adminpanel/game-management-flow.md section 2b). **Check URL** checks it
 * at once and saves it with the result, which shows as one line per check. A busy or unreachable site gets
 * **Check again**.
 */
export function ExternalUrlCheck({
  game,
  canEdit,
  updatedAt,
  onSaved,
}: ExternalUrlCheckProps): JSX.Element {
  const form = useAppForm(ExternalUrlFormSchema, { externalUrl: game.externalUrl ?? '' });
  const check = useCheckExternalUrl();
  const fetchLatest = useFetchLatestGame();
  const [result, setResult] = useState<ExternalSource | null>(null);
  const readOnly = !canEdit;
  const canManageSettings = can(useAdminSession().permissions, 'settings.manage');
  const isDirty = form.formState.isDirty;
  const canCheckAgain =
    !readOnly &&
    !isDirty &&
    game.externalUrl !== null &&
    game.externalCheckStatus === 'UNREACHABLE';

  return (
    <AppForm
      form={form}
      label="Game address"
      saveLabel="Check URL"
      savedMessage="Address checked and saved"
      fieldLabels={{ externalUrl: 'Game address' }}
      readOnly={readOnly}
      onSave={async (values) => {
        const source = await check
          .mutateAsync({ gameId: game.id, body: { externalUrl: values.externalUrl, updatedAt } })
          .catch((error: unknown) => {
            throw refusedAddressAsFieldError(error);
          });
        setResult(source);
        onSaved(source.updatedAt);
        return { externalUrl: source.externalUrl ?? values.externalUrl };
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest(game.id);
        onSaved(latest.updatedAt);
        setResult(null);
        form.reset({ externalUrl: latest.externalUrl ?? '' });
      }}
    >
      <FormSection
        title="Game address"
        description="The page on the other site that shows the game. Checking it also saves it."
      >
        <TextField<ExternalUrlValues>
          name="externalUrl"
          label="Game address"
          type="url"
          required
          readOnly={readOnly}
          hint="An https:// address on a domain from the allowed list."
        />
        {result === null ? (
          <SavedCheck game={game} />
        ) : (
          <div className="flex flex-col gap-2">
            <CheckList lines={checkLinesOf(result.failure, result.externalCheckReason)} />
            {result.failure === null ? (
              <p className="text-body-sm font-semibold">This game can be embedded.</p>
            ) : null}
            {result.failure === 'DOMAIN_NOT_ALLOWED' && canManageSettings ? (
              <p className="text-body-sm">
                <Link href={routes.settingsGroup('games')} className="text-acc underline">
                  Add it to the trusted domains
                </Link>{' '}
                in the Games settings, then check the address again.
              </p>
            ) : null}
          </div>
        )}
        {canCheckAgain ? (
          <div>
            <Button type="submit" variant="soft">
              Check again
            </Button>
          </div>
        ) : null}
      </FormSection>
    </AppForm>
  );
}
