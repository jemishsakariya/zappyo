'use client';

import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import type { GameType, SubmissionStatus } from '@zappyo/validation';

import { FormAlert } from '@/components/form-alert';
import { useBotCheck } from '@/features/bot-check';

import type { FileLimits } from '../lib/file-checks';
import { ResendVerification } from './resend-verification';
import { SubmissionDetailsForm, type CreatedSubmissionStep } from './submission-details-form';
import { SubmissionFiles } from './submission-files';

export type SubmitGameFlowProps = {
  allowedGameTypes: readonly GameType[];
  termsVersion: string;
  termsHref: string;
  limits: FileLimits;
  botCheckSiteKey: string;
};

/** Where the developer is: the form, then the files, then done. */
type Step =
  | { name: 'details' }
  | { name: 'files'; created: CreatedSubmissionStep }
  | { name: 'finished'; created: CreatedSubmissionStep; status: SubmissionStatus };

/** Said once a new verification email was asked for. */
const RESENT_MESSAGE =
  'We sent a new link. Check your inbox, and your spam folder too. The link works for 24 hours.';

/** A step's heading, which gets the focus when the step opens so screen readers follow. */
function StepHeading({ children }: { children: string }): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <h3 ref={heading} tabIndex={-1} className="text-title-card outline-none">
      {children}
    </h3>
  );
}

function CheckEmail({ email, children }: { email: string; children: ReactNode }): JSX.Element {
  return (
    <p className="text-body text-mute">
      We sent a link to <strong className="text-ink">{email}</strong>. {children}
    </p>
  );
}

/**
 * The submission on `/submit-game` (P6-FE-02, P6-FE-03, P6-FE-05): the form; once the submission exists,
 * "Check your email" with the address and a resend action, and the file uploads; then where it stands.
 * One bot check serves the form and the resend.
 */
export function SubmitGameFlow({
  allowedGameTypes,
  termsVersion,
  termsHref,
  limits,
  botCheckSiteKey,
}: SubmitGameFlowProps): JSX.Element {
  const check = useBotCheck(botCheckSiteKey);
  const [step, setStep] = useState<Step>({ name: 'details' });

  if (step.name === 'details') {
    return (
      <SubmissionDetailsForm
        allowedGameTypes={allowedGameTypes}
        termsVersion={termsVersion}
        termsHref={termsHref}
        check={check}
        onCreated={(created) => {
          setStep({ name: 'files', created });
        }}
      />
    );
  }

  const { created } = step;
  const resend = (
    <ResendVerification
      target={{ submissionId: created.submissionId, uploadToken: created.uploadToken }}
      check={check}
      sentMessage={RESENT_MESSAGE}
    />
  );

  if (step.name === 'files') {
    return (
      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-3">
          <StepHeading>Check your email</StepHeading>
          <CheckEmail email={created.email}>
            Open it to confirm your address; it works for 24 hours. Meanwhile, add your game’s files
            below.
          </CheckEmail>
          {resend}
        </section>
        <section className="flex flex-col gap-5">
          <h3 className="text-title-card">Add your game’s files</h3>
          <SubmissionFiles
            access={created}
            gameType={created.gameType}
            limits={limits}
            headingLevel="h4"
            onFinished={({ status }) => {
              setStep({ name: 'finished', created, status });
            }}
          />
        </section>
      </div>
    );
  }

  if (step.status === 'PENDING_EMAIL_VERIFICATION') {
    return (
      <section className="flex flex-col gap-3">
        <StepHeading>Your files are in</StepHeading>
        <FormAlert tone="info">
          {`One step left: confirm your email. Your game “${created.gameTitle}” goes to review as soon as you do.`}
        </FormAlert>
        <CheckEmail email={created.email}>
          The link works for 24 hours. Every update about your game comes to this address.
        </CheckEmail>
        {resend}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <StepHeading>Your game is in the review queue</StepHeading>
      <FormAlert tone="info">
        {`Thank you. We check the files first, then our team plays your game. We will write to ${created.email}.`}
      </FormAlert>
    </section>
  );
}
