import type {
  AdminHomepageSection,
  CreateHomepageSectionBody,
  HomepageSectionTypeInfo,
  ReplaceHomepageSectionGamesBody,
  UpdateHomepageSectionBody,
} from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import {
  createSection,
  deleteSection,
  listSections,
  listSectionTypes,
  reorderSections,
  replaceSectionGames,
  updateSection,
} from './homepage.api';

/** Cache keys of the homepage (kyp/adminpanel/conventions.md section 1). */
export const homepageKeys = {
  all: ['homepage'] as const,
  sections: () => [...homepageKeys.all, 'sections'] as const,
  sectionTypes: () => [...homepageKeys.all, 'section-types'] as const,
};

/** Every section in homepage order. */
export function useHomepageSections(): UseQueryResult<AdminHomepageSection[]> {
  return useQuery({
    queryKey: homepageKeys.sections(),
    queryFn: ({ signal }) => listSections(signal),
  });
}

/** The types the editor offers; they change only with a new release. */
export function useSectionTypes(): UseQueryResult<HomepageSectionTypeInfo[]> {
  return useQuery({
    queryKey: homepageKeys.sectionTypes(),
    queryFn: ({ signal }) => listSectionTypes(signal),
    staleTime: Infinity,
  });
}

/**
 * Saves a new order for the sortable list. The answer is the whole list, which replaces the cached one; a
 * refusal loads the list again (someone may have added or removed a section) and rejects, so the list
 * snaps back.
 */
export function useReorderSections(): (orderedIds: string[]) => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    async (orderedIds: string[]): Promise<void> => {
      try {
        queryClient.setQueryData(homepageKeys.sections(), await reorderSections(orderedIds));
      } catch (error) {
        await queryClient.invalidateQueries({ queryKey: homepageKeys.sections() });
        throw error;
      }
    },
    [queryClient],
  );
}

/** Every other change loads the list again, after success and after a refusal alike. */
function useSectionChange<Result, Variables>(
  change: (variables: Variables) => Promise<Result>,
): UseMutationResult<Result, Error, Variables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: homepageKeys.sections() });
    },
  });
}

export function useCreateSection(): UseMutationResult<
  AdminHomepageSection,
  Error,
  CreateHomepageSectionBody
> {
  return useSectionChange((body: CreateHomepageSectionBody) => createSection(body));
}

export type SectionUpdate = { sectionId: string; body: UpdateHomepageSectionBody };

export function useUpdateSection(): UseMutationResult<AdminHomepageSection, Error, SectionUpdate> {
  return useSectionChange(({ sectionId, body }: SectionUpdate) => updateSection(sectionId, body));
}

export type SectionGamesUpdate = { sectionId: string; body: ReplaceHomepageSectionGamesBody };

export function useReplaceSectionGames(): UseMutationResult<
  AdminHomepageSection,
  Error,
  SectionGamesUpdate
> {
  return useSectionChange(({ sectionId, body }: SectionGamesUpdate) =>
    replaceSectionGames(sectionId, body),
  );
}

export function useDeleteSection(): UseMutationResult<void, Error, string> {
  return useSectionChange((sectionId: string) => deleteSection(sectionId));
}
