'use client';

import { useMemo, useState } from 'react';
import type { z } from 'zod';

import type { ListQuerySchema } from '@/lib/url-table-state';

import { tableStateOf, type UrlTableState } from './use-url-table-state';

/**
 * The same list state as `useUrlTableState`, kept in the component instead of the URL: for a list inside a
 * dialog (the media picker), whose search must not change the page underneath.
 */
export function useLocalTableState<Schema extends ListQuerySchema>(
  schema: Schema,
  initialQuery = '',
): UrlTableState<z.output<Schema>> {
  const [query, setQuery] = useState(initialQuery);
  return useMemo(() => tableStateOf(schema, query, setQuery), [schema, query]);
}
