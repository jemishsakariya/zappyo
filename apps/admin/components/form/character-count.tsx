'use client';

import type { JSX } from 'react';
import { useFormContext, useWatch, type FieldValues, type Path } from 'react-hook-form';

import { cn } from '@zappyo/ui';

/**
 * "48 of 60 characters" under a field whose text should stay within a length (a meta title). Past it, the
 * count turns to the warning colour and says so in words. Advice only: the schema decides what is allowed.
 */
export function CharacterCount<Values extends FieldValues>({
  name,
  recommendedLength,
}: {
  name: Path<Values>;
  recommendedLength: number;
}): JSX.Element {
  const { control } = useFormContext<Values>();
  const value: unknown = useWatch({ control, name });
  const used = typeof value === 'string' ? value.length : 0;
  const isOver = used > recommendedLength;
  return (
    <p
      className={cn('self-end text-meta tabular-nums', isOver ? 'text-warning' : 'text-mute')}
      aria-live="polite"
    >
      {used} of {recommendedLength} characters
      {isOver ? ' (longer than advised)' : ''}
    </p>
  );
}
