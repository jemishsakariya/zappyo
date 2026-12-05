import { CircleAlert } from 'lucide-react';
import type { JSX } from 'react';

import { actionErrorMessage } from '@/components/feedback/toast-store';
import { isApiError } from '@/services/api-error';

const FALLBACK = 'We could not save. Please try again.';

/** Above the form: a save failure that belongs to no field, with the request id for support. */
export function FormErrorBanner({ error }: { error: unknown }): JSX.Element {
  const requestId = isApiError(error) ? error.requestId : null;
  return (
    <div role="alert" className="flex gap-3 rounded-md bg-surf2 px-4 py-3 text-body-sm">
      <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-danger" />
      <div className="flex flex-col gap-1">
        <p className="text-danger">{actionErrorMessage(error, FALLBACK)}</p>
        {requestId === null ? null : (
          <p className="text-meta text-mute">
            Request id: <span className="font-mono">{requestId}</span>
          </p>
        )}
      </div>
    </div>
  );
}
