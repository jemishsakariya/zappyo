import type {
  AdminSubmission,
  AdminSubmissionListItem,
  ConvertedSubmission,
  EmailPreview,
  ListSubmissionsQuery,
  PreviewToken,
  SubmissionEmailPreviewBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { inboxCountKeys } from '@/components/inbox-counts';
import { developerKeys } from '@/features/developers';
import { gameKeys } from '@/features/games';
import { previewRefreshDelay } from '@/features/game-builds';
import type { ListResult } from '@/services/api-client';

import {
  addSubmissionNote,
  convertSubmission,
  createSubmissionPreviewToken,
  decideSubmission,
  getSubmission,
  listSubmissions,
  previewDecisionEmail,
  type SubmissionDecision,
} from './submissions.api';

/** Cache keys of the submissions (kyp/adminpanel/conventions.md section 1). */
export const submissionKeys = {
  all: ['submissions'] as const,
  lists: () => [...submissionKeys.all, 'list'] as const,
  list: (params: ListSubmissionsQuery) => [...submissionKeys.lists(), params] as const,
  detail: (submissionId: string) => [...submissionKeys.all, 'detail', submissionId] as const,
  // Beside the detail, not under it: reloading the detail asks for no new preview address or email.
  emailPreview: (submissionId: string, body: SubmissionEmailPreviewBody) =>
    [...submissionKeys.all, 'email-preview', submissionId, body] as const,
  preview: (submissionId: string) => [...submissionKeys.all, 'preview', submissionId] as const,
};

/** One page of the queue; the previous page stays on screen while the next loads. */
export function useSubmissions(
  params: ListSubmissionsQuery,
): UseQueryResult<ListResult<AdminSubmissionListItem>> {
  return useQuery({
    queryKey: submissionKeys.list(params),
    queryFn: ({ signal }) => listSubmissions(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One submission, read again while its files are still being scanned. */
export function useSubmission(submissionId: string): UseQueryResult<AdminSubmission> {
  return useQuery({
    queryKey: submissionKeys.detail(submissionId),
    queryFn: ({ signal }) => getSubmission(submissionId, signal),
    refetchInterval: (query) => (query.state.data?.status === 'SCANNING' ? 5_000 : false),
  });
}

/**
 * After a change: the answer becomes the cached submission, and the queue, the sidebar counts and the
 * developer's page (which lists the submission's status) load again.
 */
async function showChanged(queryClient: QueryClient, saved: AdminSubmission): Promise<void> {
  queryClient.setQueryData(submissionKeys.detail(saved.id), saved);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: submissionKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inboxCountKeys.all }),
    queryClient.invalidateQueries({ queryKey: developerKeys.detail(saved.developer.id) }),
  ]);
}

/** Adds an internal note; resolves once the thread shows it. */
export function useAddSubmissionNote(
  submissionId: string,
): UseMutationResult<AdminSubmission, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => addSubmissionNote(submissionId, message),
    onSuccess: (saved) => {
      queryClient.setQueryData(submissionKeys.detail(saved.id), saved);
    },
  });
}

/** Request changes, approve or reject. Errors (a `409` above all) are shown by the dialog. */
export function useDecideSubmission(
  submissionId: string,
): UseMutationResult<AdminSubmission, Error, SubmissionDecision> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (decision: SubmissionDecision) => decideSubmission(submissionId, decision),
    onSuccess: (saved) => showChanged(queryClient, saved),
  });
}

/** Reads the submission again past the cache: after another reviewer acted first. */
export function useReloadSubmission(submissionId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: submissionKeys.detail(submissionId) }),
      queryClient.invalidateQueries({ queryKey: submissionKeys.lists() }),
      queryClient.invalidateQueries({ queryKey: inboxCountKeys.all }),
    ]);
  };
}

/**
 * The email a decision would send, for the dialog's read-only preview. `body` is `null` until there is
 * something to show (a required message still empty).
 */
export function useDecisionEmailPreview(
  submissionId: string,
  body: SubmissionEmailPreviewBody | null,
): UseQueryResult<EmailPreview> {
  return useQuery({
    queryKey: submissionKeys.emailPreview(
      submissionId,
      body ?? { decision: 'APPROVE', message: '' },
    ),
    queryFn: ({ signal }) =>
      previewDecisionEmail(submissionId, body ?? { decision: 'APPROVE', message: '' }, signal),
    enabled: body !== null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
}

/** Makes the draft game; the submission, its queue row, the developer and the games lists load again. */
export function useConvertSubmission(
  submissionId: string,
): UseMutationResult<ConvertedSubmission, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => convertSubmission(submissionId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: submissionKeys.all }),
        queryClient.invalidateQueries({ queryKey: developerKeys.all }),
        queryClient.invalidateQueries({ queryKey: gameKeys.lists() }),
      ]);
    },
  });
}

/**
 * The submission's private preview address, renewed a minute before it ends (as a build's, P2-AD-19). Never
 * cached across pages: a new page asks for a new address.
 */
export function useSubmissionPreviewAddress(
  submissionId: string,
  enabled: boolean,
): UseQueryResult<PreviewToken> {
  return useQuery({
    queryKey: submissionKeys.preview(submissionId),
    queryFn: () => createSubmissionPreviewToken(submissionId),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchIntervalInBackground: true,
    refetchInterval: (query) => {
      const token = query.state.data;
      return token === undefined ? false : previewRefreshDelay(token.expiresAt, Date.now());
    },
  });
}
