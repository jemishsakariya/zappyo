import type { JSX } from 'react';

import type { SubmissionsClosedReason } from '@zappyo/validation';
import { EmptyState } from '@zappyo/ui';

export type SubmissionsClosedNoticeProps = {
  /** Why the API says closed (`GET /v1/submissions/config`). */
  reason: SubmissionsClosedReason;
};

/** What each closed reason tells the developer. */
const NOTICES: Readonly<Record<SubmissionsClosedReason, { title: string; description: string }>> = {
  SWITCHED_OFF: {
    title: 'Submissions are closed for now',
    description:
      'We are not taking new games at the moment. Please come back later: the form is back here as soon as we open again.',
  },
  TERMS_NOT_PUBLISHED: {
    title: 'Submissions open soon',
    description:
      'We are finishing the terms for developers. The form opens here as soon as they are published.',
  },
};

/**
 * What `/submit-game` shows instead of the form while submissions are closed (P6-FE-06; decision 0028
 * section 3): the switch is off, or the developer terms are not published.
 */
export function SubmissionsClosedNotice({ reason }: SubmissionsClosedNoticeProps): JSX.Element {
  const notice = NOTICES[reason];
  return <EmptyState title={notice.title} description={notice.description} />;
}
