'use client';

import type { AdminSubmission } from '@zappyo/validation';
import { useEffect, useId, useRef, useState, type JSX } from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  Select,
  Textarea,
  errorId,
  hintId,
} from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { FormErrorBanner } from '@/components/form/form-error-banner';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import { isApiError } from '@/services/api-error';

import {
  useDecideSubmission,
  useDecisionEmailPreview,
  useReloadSubmission,
} from '../api/submissions.queries';
import { DECISION_COPY, decisionFor, emailPreviewBodyOf, withCommonReason } from '../lib/decisions';
import { COMMON_REJECT_REASONS, type DecisionKind } from '../lib/submission-review';

/*
 * One review decision (P6-AD-04): Request changes, Approve or Reject, each in its own dialog with the text
 * the developer will read and a read-only preview of the email they will get (rendered by the server's
 * templates, shown as its plain-text part: nothing from it is ever rendered as HTML). A `409
 * SUBMISSION_STATUS_CHANGED` means another reviewer acted first, or the page is out of date: the dialog says
 * so and offers to reload the submission.
 */

/** How long the text must rest before the email preview is asked for again. */
export const EMAIL_PREVIEW_DELAY_MS = 400;

/** `value`, once it has not changed for `delay` milliseconds. */
function useSettled<Value>(value: Value, delay: number): Value {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);
  return settled;
}

/** The status a `409` says the submission has now, as its label. */
function currentStatusText(error: unknown): string | null {
  if (!isApiError(error) || typeof error.details !== 'object' || error.details === null) {
    return null;
  }
  const status: unknown = Object.getOwnPropertyDescriptor(error.details, 'status')?.value;
  if (typeof status !== 'string') {
    return null;
  }
  const looks: Readonly<Record<string, { label: string }>> = STATUS_LOOKS.submission;
  return Object.hasOwn(looks, status) ? (looks[status]?.label ?? null) : null;
}

/** The read-only email preview: subject and text, or why there is none yet. */
function EmailPreview({
  submissionId,
  kind,
  text,
}: {
  submissionId: string;
  kind: DecisionKind;
  text: string;
}): JSX.Element {
  const headingId = useId();
  const body = emailPreviewBodyOf(kind, useSettled(text, EMAIL_PREVIEW_DELAY_MS));
  const preview = useDecisionEmailPreview(submissionId, body);

  function content(): JSX.Element {
    if (body === null) {
      return (
        <p className="text-body-sm text-mute">
          {kind === 'REJECT'
            ? 'Write the reason to see the email.'
            : 'Write the message to see the email.'}
        </p>
      );
    }
    if (preview.data === undefined) {
      return preview.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          The email preview could not be loaded. You can still send the decision.
        </p>
      ) : (
        <p className="text-body-sm text-mute">Preparing the preview…</p>
      );
    }
    return (
      <div className="flex flex-col gap-2" aria-busy={preview.isFetching}>
        <p className="text-body-sm">
          <span className="text-mute">Subject: </span>
          <span className="font-semibold text-ink">{preview.data.subject}</span>
        </p>
        <pre className="rounded-md bg-surf2 p-3 font-sans text-body-sm break-words whitespace-pre-wrap text-ink">
          {preview.data.text}
        </pre>
      </div>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 id={headingId} className="text-body font-semibold text-ink">
        Email the developer will get
      </h3>
      {content()}
    </section>
  );
}

/** "Pick a common reason": fills the box, which the reviewer can still change. */
function CommonReasonPicker({ onPick }: { onPick: (reason: string) => void }): JSX.Element {
  const id = useId();
  return (
    <Field htmlFor={id} label="Common reasons">
      <Select
        id={id}
        value=""
        onChange={(event) => {
          if (event.target.value !== '') {
            onPick(event.target.value);
          }
        }}
      >
        <option value="">Pick a reason to add it to the box</option>
        {COMMON_REJECT_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {reason}
          </option>
        ))}
      </Select>
    </Field>
  );
}

type DecisionDialogProps = {
  submission: Pick<AdminSubmission, 'id' | 'gameTitle'>;
  kind: DecisionKind;
};

/** The decision's button and its dialog. Focus returns to the button when the dialog closes. */
export function DecisionDialog({ submission, kind }: DecisionDialogProps): JSX.Element {
  const copy = DECISION_COPY[kind];
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const textId = useId();
  const textBox = useRef<HTMLTextAreaElement>(null);
  const decide = useDecideSubmission(submission.id);
  const reload = useReloadSubmission(submission.id);
  const isStale = isApiError(failure, 'SUBMISSION_STATUS_CHANGED');

  function changeOpen(next: boolean): void {
    if (decide.isPending) {
      return;
    }
    if (next) {
      setText('');
      setProblem(null);
      setFailure(null);
    }
    setOpen(next);
  }

  async function send(): Promise<void> {
    if (decide.isPending) {
      return;
    }
    const checked = decisionFor(kind, text);
    if (checked.decision === null) {
      setProblem(checked.problem);
      textBox.current?.focus();
      return;
    }
    setProblem(null);
    setFailure(null);
    try {
      await decide.mutateAsync(checked.decision);
      setOpen(false);
      toast.success(copy.done);
    } catch (error) {
      setFailure(error);
    }
  }

  async function reloadAndClose(): Promise<void> {
    await reload();
    setOpen(false);
  }

  const statusNow = currentStatusText(failure);
  const describedBy = problem === null ? hintId(textId) : errorId(textId);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={kind === 'APPROVE' ? 'solid' : 'soft'} size="md">
          {copy.action}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={copy.title(submission.gameTitle)}
        description={copy.description}
        showClose={false}
        className="max-h-[90dvh] max-w-160 overflow-y-auto"
      >
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {kind === 'REJECT' ? (
            <CommonReasonPicker
              onPick={(reason) => {
                setText((current) => withCommonReason(current, reason));
                setProblem(null);
                textBox.current?.focus();
              }}
            />
          ) : null}
          <Field
            htmlFor={textId}
            label={copy.fieldLabel}
            hint={copy.fieldHint}
            error={problem ?? undefined}
          >
            <Textarea
              ref={textBox}
              id={textId}
              rows={5}
              value={text}
              maxLength={copy.limit}
              aria-required={kind !== 'APPROVE'}
              aria-invalid={problem !== null}
              aria-describedby={describedBy}
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
          </Field>
          <EmailPreview submissionId={submission.id} kind={kind} text={text} />
          {isStale ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-md bg-surf2 px-4 py-3 text-body-sm"
            >
              <p className="text-danger">
                This submission changed since you opened it
                {statusNow === null ? '' : `: it is now “${statusNow}”`}. Someone else may have
                decided first. Nothing was sent.
              </p>
              <Button
                type="button"
                variant="soft"
                size="sm"
                className="self-start"
                onClick={() => void reloadAndClose()}
              >
                Reload the submission
              </Button>
            </div>
          ) : null}
          {failure !== null && !isStale ? <FormErrorBanner error={failure} /> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="soft" disabled={decide.isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant={copy.tone === 'danger' ? 'danger' : 'solid'}
              disabled={decide.isPending || isStale}
            >
              {decide.isPending ? 'Sending…' : copy.confirm}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
