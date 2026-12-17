import {
  ApproveSubmissionBodySchema,
  RejectSubmissionBodySchema,
  RequestSubmissionChangesBodySchema,
  type SubmissionEmailPreviewBody,
} from '@zappyo/validation';

import type { SubmissionDecision } from '../api/submissions.api';

import type { DecisionKind } from './submission-review';

/*
 * The three decisions of P6-AD-04: what each dialog says, how its text is checked (the shared schemas of
 * the review routes, so the panel refuses exactly what the API refuses) and the bodies it sends.
 */

export type DecisionCopy = {
  /** The button on the review screen. */
  action: string;
  /** The dialog's question, with the game's title. */
  title: (gameTitle: string) => string;
  description: string;
  /** The text box's label. */
  fieldLabel: string;
  fieldHint: string;
  /** The confirm button: names the action. */
  confirm: string;
  /** The toast after it worked. */
  done: string;
  tone: 'default' | 'danger';
  limit: number;
};

export const DECISION_COPY: Readonly<Record<DecisionKind, DecisionCopy>> = {
  REQUEST_CHANGES: {
    action: 'Request changes',
    title: (gameTitle) => `Ask for changes to “${gameTitle}”?`,
    description:
      'The developer is emailed your message and can upload new files for as long as the submission settings allow.',
    fieldLabel: 'Message to the developer (required)',
    fieldHint: 'Say what to change. Up to 5,000 characters.',
    confirm: 'Ask for changes',
    done: 'Changes requested. The developer is emailed.',
    tone: 'default',
    limit: 5_000,
  },
  APPROVE: {
    action: 'Approve',
    title: (gameTitle) => `Approve “${gameTitle}”?`,
    description:
      'The developer is emailed that their game is accepted. Approving publishes nothing: convert the submission to a draft game next.',
    fieldLabel: 'Message to the developer (optional)',
    fieldHint: 'Added to the email. Up to 5,000 characters.',
    confirm: 'Approve submission',
    done: 'Submission approved. The developer is emailed.',
    tone: 'default',
    limit: 5_000,
  },
  REJECT: {
    action: 'Reject',
    title: (gameTitle) => `Reject “${gameTitle}”?`,
    description:
      'The developer is emailed the reason. A rejected submission cannot be reopened: they would need to send the game again.',
    fieldLabel: 'Reason (required)',
    fieldHint:
      'Pick a common reason or write your own. The developer reads it. Up to 2,000 characters.',
    confirm: 'Reject submission',
    done: 'Submission rejected. The developer is emailed.',
    tone: 'danger',
    limit: 2_000,
  },
};

/** The decision to send for the text written, or the problem to show on the text box. */
export function decisionFor(
  kind: DecisionKind,
  text: string,
): { decision: SubmissionDecision; problem: null } | { decision: null; problem: string } {
  switch (kind) {
    case 'REQUEST_CHANGES': {
      const parsed = RequestSubmissionChangesBodySchema.safeParse({ message: text });
      return parsed.success
        ? { decision: { decision: kind, message: parsed.data.message }, problem: null }
        : { decision: null, problem: parsed.error.issues[0]?.message ?? 'Write a message.' };
    }
    case 'APPROVE': {
      const parsed = ApproveSubmissionBodySchema.safeParse({ message: text });
      return parsed.success
        ? { decision: { decision: kind, message: parsed.data.message }, problem: null }
        : {
            decision: null,
            problem: parsed.error.issues[0]?.message ?? 'Use at most 5,000 characters.',
          };
    }
    case 'REJECT': {
      const parsed = RejectSubmissionBodySchema.safeParse({ reason: text });
      return parsed.success
        ? { decision: { decision: kind, reason: parsed.data.reason }, problem: null }
        : { decision: null, problem: parsed.error.issues[0]?.message ?? 'Give a reason.' };
    }
  }
}

/**
 * What the email preview is asked for: the text as it would be sent. `null` while a required text is
 * still empty (there is nothing to show yet) or too long.
 */
export function emailPreviewBodyOf(
  kind: DecisionKind,
  text: string,
): SubmissionEmailPreviewBody | null {
  const { decision } = decisionFor(kind, text);
  if (decision === null) {
    return null;
  }
  switch (decision.decision) {
    case 'REQUEST_CHANGES':
      return { decision: 'REQUEST_CHANGES', message: decision.message };
    case 'APPROVE':
      return { decision: 'APPROVE', message: decision.message };
    case 'REJECT':
      return { decision: 'REJECT', reason: decision.reason };
  }
}

/** The box's text after picking a common reason: the reason, after what was already written. */
export function withCommonReason(current: string, reason: string): string {
  const trimmed = current.trimEnd();
  return trimmed === '' ? reason : `${trimmed}\n${reason}`;
}
