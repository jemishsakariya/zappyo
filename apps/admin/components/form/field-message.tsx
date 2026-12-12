import type { JSX } from 'react';

import { errorId, hintId } from '@zappyo/ui';

/** The id of the line under a field that describes it: its error when it has one, else its hint. */
export function messageIdOf(
  id: string,
  hint: string | undefined,
  error: string | undefined,
): string | undefined {
  if (error !== undefined) {
    return errorId(id);
  }
  return hint === undefined ? undefined : hintId(id);
}

/** The error or hint under a field that does not use `<Field>` (its label is beside the control). */
export function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string;
  error: string | undefined;
  hint: string | undefined;
}): JSX.Element | null {
  if (error !== undefined) {
    return (
      <p id={errorId(id)} className="text-meta text-danger">
        {error}
      </p>
    );
  }
  if (hint !== undefined) {
    return (
      <p id={hintId(id)} className="text-meta text-mute">
        {hint}
      </p>
    );
  }
  return null;
}
