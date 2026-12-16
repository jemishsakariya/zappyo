import type {
  AdminContactSubmission,
  AdminContactSubmissionListItem,
  ListContactSubmissionsQuery,
  UpdateInboxItemBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { inboxCountKeys } from '@/components/inbox-counts';
import type { ListResult } from '@/services/api-client';

import {
  getContactSubmission,
  listContactSubmissions,
  updateContactSubmission,
} from './contact.api';

/** Cache keys of the contact inbox (kyp/adminpanel/conventions.md section 1). */
export const contactKeys = {
  all: ['contact-submissions'] as const,
  lists: () => [...contactKeys.all, 'list'] as const,
  list: (params: ListContactSubmissionsQuery) => [...contactKeys.lists(), params] as const,
  detail: (contactSubmissionId: string) =>
    [...contactKeys.all, 'detail', contactSubmissionId] as const,
};

/** One page of the inbox; the previous page stays on screen while the next loads. */
export function useContactSubmissions(
  params: ListContactSubmissionsQuery,
): UseQueryResult<ListResult<AdminContactSubmissionListItem>> {
  return useQuery({
    queryKey: contactKeys.list(params),
    queryFn: ({ signal }) => listContactSubmissions(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One message, while its drawer is open. */
export function useContactSubmission(
  contactSubmissionId: string | null,
): UseQueryResult<AdminContactSubmission> {
  return useQuery({
    queryKey: contactKeys.detail(contactSubmissionId ?? ''),
    queryFn: ({ signal }) => getContactSubmission(contactSubmissionId ?? '', signal),
    enabled: contactSubmissionId !== null,
  });
}

/** Reads a message again past the cache: after a stale save. */
export function useFetchLatestContactSubmission(): (
  contactSubmissionId: string,
) => Promise<AdminContactSubmission> {
  const queryClient = useQueryClient();
  return useCallback(
    (contactSubmissionId: string) =>
      queryClient.fetchQuery({
        queryKey: contactKeys.detail(contactSubmissionId),
        queryFn: ({ signal }) => getContactSubmission(contactSubmissionId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/**
 * Saves a change or a note: the answer becomes the cached message, and the lists and the sidebar counts
 * load again (a status change moves the message in or out of the open ones).
 */
export function useUpdateContactSubmission(): UseMutationResult<
  AdminContactSubmission,
  Error,
  { contactSubmissionId: string; body: UpdateInboxItemBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactSubmissionId, body }) =>
      updateContactSubmission(contactSubmissionId, body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(contactKeys.detail(saved.id), saved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: contactKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: inboxCountKeys.all }),
      ]);
    },
  });
}
