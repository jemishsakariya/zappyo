'use client';

import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import type { VerifiedSubmission } from '@zappyo/validation';
import { Button } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { useBotCheck } from '@/features/bot-check';
import { publicFormErrorMessage } from '@/lib/form-messages';
import { routes } from '@/lib/routes';
import { ApiError } from '@/services/api-errors';
import { verifySubmissionEmail } from '@/services/submissions.service';

import { useAddressTokenRequest } from '../hooks/use-address-token-request';
import { ResendVerification } from './resend-verification';

export type SubmissionVerifyResultProps = {
  botCheckSiteKey: string;
};

/** Said once a new link was asked for from an old one: the API answers the same in every case. */
const RESENT_FROM_OLD_LINK_MESSAGE =
  'If your submission is still waiting for its email, a new link is on its way. Check your inbox, and your spam folder too.';

function Result({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-title-card">{title}</h2>
      {children}
    </div>
  );
}

function Text({ children }: { children: ReactNode }): JSX.Element {
  return <p className="text-body text-mute">{children}</p>;
}

function SubmitPageLink({ children }: { children: string }): JSX.Element {
  return (
    <Link href={routes.submitGame()} className="text-body-sm">
      {children}
    </Link>
  );
}

/** A link that worked once already, or ran out: confirmed already, or a new link can be sent. */
function UsedOrExpiredLink({
  token,
  botCheckSiteKey,
}: {
  token: string;
  botCheckSiteKey: string;
}): JSX.Element {
  const check = useBotCheck(botCheckSiteKey);
  return (
    <Result title="This link has expired or was already used">
      <Text>
        Each link works once, for 24 hours. If you already confirmed your email, there is nothing
        more to do: we will write to you about your game. If not, ask for a new link.
      </Text>
      <ResendVerification
        target={{ token }}
        check={check}
        sentMessage={RESENT_FROM_OLD_LINK_MESSAGE}
      />
    </Result>
  );
}

function Verified({ submission }: { submission: VerifiedSubmission }): JSX.Element {
  if (submission.status === 'AWAITING_FILES') {
    return (
      <Result title="Your email is confirmed">
        <Text>
          {`Now add the files of “${submission.gameTitle}” on the page where you filled in the form, then press “Send for review”. If you closed that page, please fill in the form again.`}
        </Text>
      </Result>
    );
  }
  return (
    <Result title="Your game is in the review queue">
      <Text>
        {`Your email is confirmed. We are checking the files of “${submission.gameTitle}”, then our team plays it. We will write to you by email, with a link to follow your game.`}
      </Text>
    </Result>
  );
}

/**
 * `/submit-game/verify` (P6-FE-05): confirms the developer's email with the emailed link's token, taken
 * out of the address first. Shows the game in the review queue (or waiting for its files), a used or
 * expired link with a resend, or a link that is not valid.
 */
export function SubmissionVerifyResult({
  botCheckSiteKey,
}: SubmissionVerifyResultProps): JSX.Element {
  const { request, again } = useAddressTokenRequest(verifySubmissionEmail);

  switch (request.kind) {
    case 'reading':
      return <FormAlert tone="info">Confirming your email…</FormAlert>;
    case 'no-token':
      return (
        <Result title="This link is not valid">
          <Text>
            The address is incomplete. Open the link from our email again, or copy the whole address
            into your browser.
          </Text>
          <SubmitPageLink>Go to the game submission page</SubmitPageLink>
        </Result>
      );
    case 'done':
      return <Verified submission={request.value} />;
    case 'failed':
      if (request.error instanceof ApiError && request.error.code === 'INVALID_TOKEN') {
        return <UsedOrExpiredLink token={request.token} botCheckSiteKey={botCheckSiteKey} />;
      }
      return (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error">{publicFormErrorMessage(request.error)}</FormAlert>
          <Button type="button" size="md" onClick={again}>
            Try again
          </Button>
        </div>
      );
  }
}
