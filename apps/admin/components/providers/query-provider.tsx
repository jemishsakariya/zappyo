'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type JSX, type ReactNode } from 'react';

import { createQueryClient } from '@/services/query-client';

type QueryProviderProps = {
  children: ReactNode;
};

/** Gives every screen the one server-state cache. Created once per browser tab. */
export function QueryProvider({ children }: QueryProviderProps): JSX.Element {
  const [queryClient] = useState(createQueryClient);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
