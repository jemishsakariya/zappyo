'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  CreateGameReportBodySchema,
  GAME_REPORT_REASONS,
  type CreateGameReportBody,
  type GameReportReason,
} from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, DialogClose, Field, Input, Textarea, errorId } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { BotCheck, useBotCheck } from '@/features/bot-check';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { fieldError, inputErrorProps } from '@/lib/field-props';
import { BOT_CHECK_PENDING_MESSAGE, publicFormErrorMessage } from '@/lib/form-messages';
import { ApiNotFoundError, isFeatureDisabled } from '@/services/api-errors';
import { sendGameReport } from '@/services/game-reports.service';

import { REPORT_REASON_LABELS, reportPageFacts, type ReportedGame } from '../lib/report-details';

/**
 * What the visitor fills in, from the shared contract: the reason (with a plain message when none is
 * chosen), the details and the email. The game, build, page and window size are added on send.
 */
const ReportFormSchema = CreateGameReportBodySchema.pick({
  message: true,
  reporterEmail: true,
}).extend({
  reason: z.enum(GAME_REPORT_REASONS, { error: 'Choose what is wrong.' }),
});
type ReportFormInput = z.input<typeof ReportFormSchema>;
type ReportFormValues = z.output<typeof ReportFormSchema>;

export const GAME_NOT_REPORTABLE_MESSAGE = 'This game cannot be reported right now.';

export type ReportGameFormProps = {
  game: ReportedGame;
  /** The reason to start with (the player's screens suggest "Game not loading"); none when `null`. */
  initialReason: GameReportReason | null;
  botCheckSiteKey: string;
  /** Called once the report is stored. */
  onSent: () => void;
};

function messageFor(error: unknown): string {
  if (isFeatureDisabled(error)) {
    // An admin switched reports off after the page was drawn (decision 0030 section 7).
    return 'Reporting problems is switched off right now.';
  }
  return error instanceof ApiNotFoundError
    ? GAME_NOT_REPORTABLE_MESSAGE
    : publicFormErrorMessage(error);
}

/** The body the API takes: the visitor's answers, the game's build and where the visitor was. */
function reportBody(
  values: ReportFormValues,
  game: ReportedGame,
): Omit<CreateGameReportBody, 'botCheckToken'> {
  return {
    reason: values.reason,
    message: values.message,
    ...(values.reporterEmail === undefined || values.reporterEmail === ''
      ? {}
      : { reporterEmail: values.reporterEmail }),
    ...(game.buildId === null ? {} : { buildId: game.buildId }),
    ...reportPageFacts(window.location, { width: window.innerWidth, height: window.innerHeight }),
  };
}

/**
 * The game report form inside `ReportGameDialog` (P6-FE-08). It exists only while the dialog is open, so
 * the bot check (decision 0029) loads only then. The report carries an `Idempotency-Key` kept while the
 * same report is retried; a refused send keeps what was chosen and typed.
 */
export function ReportGameForm({
  game,
  initialReason,
  botCheckSiteKey,
  onSent,
}: ReportGameFormProps): JSX.Element {
  const check = useBotCheck(botCheckSiteKey);
  const idempotency = useIdempotencyKey();
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ReportFormInput, unknown, ReportFormValues>({
    resolver: zodResolver(ReportFormSchema),
    defaultValues: {
      message: '',
      reporterEmail: '',
      ...(initialReason === null ? {} : { reason: initialReason }),
    },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    if (check.token === null) {
      setFailure(BOT_CHECK_PENDING_MESSAGE);
      return;
    }
    const body = reportBody(values, game);
    try {
      await sendGameReport(
        game.slug,
        { ...body, botCheckToken: check.token },
        idempotency.keyFor(body),
      );
      idempotency.forget();
      onSent();
    } catch (error) {
      setFailure(messageFor(error));
      // A bot-check token is good for one check: the widget runs again for the next try.
      check.reset();
    }
  });

  const reasonError = errors.reason?.message;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <fieldset
        className="flex flex-col gap-2"
        {...(reasonError === undefined ? {} : { 'aria-describedby': errorId('report-reason') })}
      >
        <legend className="mb-1.5 text-body-sm font-semibold text-ink">What is wrong?</legend>
        {GAME_REPORT_REASONS.map((reason) => (
          <label
            key={reason}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md bg-surf2 px-3.5 text-body-sm"
          >
            <input
              type="radio"
              value={reason}
              className="size-4 accent-acc"
              {...(reasonError === undefined ? {} : { 'aria-invalid': true })}
              {...register('reason')}
            />
            {REPORT_REASON_LABELS[reason]}
          </label>
        ))}
        {reasonError === undefined ? null : (
          <p id={errorId('report-reason')} className="text-meta text-danger">
            {reasonError}
          </p>
        )}
      </fieldset>
      <Field
        htmlFor="report-message"
        label="Details (optional)"
        hint="What happened, and on which device or browser."
        {...fieldError(errors.message?.message)}
      >
        <Textarea
          id="report-message"
          rows={3}
          {...inputErrorProps('report-message', errors.message?.message)}
          {...register('message')}
        />
      </Field>
      <Field
        htmlFor="report-email"
        label="Your email (optional)"
        hint="Only if you would like an answer."
        {...fieldError(errors.reporterEmail?.message)}
      >
        <Input
          id="report-email"
          type="email"
          autoComplete="email"
          {...inputErrorProps('report-email', errors.reporterEmail?.message)}
          {...register('reporterEmail')}
        />
      </Field>
      <BotCheck check={check} />
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="soft" size="md">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" variant="accent" size="md" disabled={isSubmitting}>
          {isSubmitting ? 'Sending…' : 'Send report'}
        </Button>
      </div>
    </form>
  );
}
