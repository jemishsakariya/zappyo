'use client';

import type { JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';

/** One group's form, or its loading and error states. */
export function GroupBody<Group>({
  query,
  subject,
  fields = 2,
  render,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: Error | null;
    data: Group | undefined;
    refetch: () => Promise<unknown>;
  };
  subject: string;
  /** How many fields the loading skeleton shows. */
  fields?: number | undefined;
  render: (loaded: Group) => JSX.Element;
}): JSX.Element {
  if (query.isPending) {
    return (
      <LoadingRegion label={`Loading ${subject}`}>
        <FormSkeleton fields={fields} />
      </LoadingRegion>
    );
  }
  if (query.isError || query.data === undefined) {
    return (
      <LoadErrorState
        subject={subject}
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  return render(query.data);
}
