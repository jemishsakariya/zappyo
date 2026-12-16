import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

export type FormAlertProps = {
  /** What happened, in plain words. */
  children: string;
  /** `error` for a refused request (announced at once), `info` for a confirmation. */
  tone: 'error' | 'info';
};

/** The message at the top of a form: a refused request, or a confirmation. */
export function FormAlert({ children, tone }: FormAlertProps): JSX.Element {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-md bg-surf2 px-4 py-3 text-body-sm',
        tone === 'error' ? 'text-danger' : 'text-ink',
      )}
    >
      {children}
    </p>
  );
}
