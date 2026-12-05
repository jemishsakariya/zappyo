import { CircleAlert } from 'lucide-react';
import type { JSX } from 'react';

import { ErrorState } from '@zappyo/ui';

import { isApiError } from '@/services/api-error';

type LoadErrorStateProps = {
  /** What was being loaded, as it reads after "We could not load": "the games", "this role". */
  subject: string;
  /** The error from the query. Its request id is shown for support. */
  error: unknown;
  /** Loads again; the query's `refetch`. */
  onRetry: () => void;
  /** 1 when the error is all the page has. */
  titleLevel?: 1 | 2 | undefined;
};

/** The words under the title: what the admin can do about this kind of failure. */
function adviceFor(error: unknown): string {
  if (isApiError(error, 'NETWORK_ERROR')) {
    return 'Check your connection, then try again.';
  }
  if (isApiError(error, 'MAINTENANCE_MODE') || isApiError(error, 'SERVICE_UNAVAILABLE')) {
    return 'The service is not available right now. Try again in a few minutes.';
  }
  return 'Try again. If it keeps happening, send the request id below to the team.';
}

/**
 * What a screen shows when its data failed to load (kyp/adminpanel/ui-ux.md section 7): an icon, a plain
 * message, Try again and the request id in small text. Never a toast, never a stack trace.
 */
export function LoadErrorState({
  subject,
  error,
  onRetry,
  titleLevel,
}: LoadErrorStateProps): JSX.Element {
  return (
    <ErrorState
      icon={<CircleAlert />}
      title={`We could not load ${subject}`}
      description={adviceFor(error)}
      onRetry={onRetry}
      requestId={isApiError(error) ? error.requestId : null}
      titleLevel={titleLevel}
    />
  );
}
