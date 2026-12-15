import {
  listOf,
  PublicGameSummarySchema,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_SUGGESTION_MIN_LENGTH,
  SearchSuggestionsSchema,
  type PublicGameSummary,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiRequest } from './api-client';

/*
 * Search (kyp/backend/api-design.md, search; decision BE-0015). Never cached by the website: the results
 * page is dynamic and `noindex`.
 */

const SearchResultsSchema = listOf(PublicGameSummarySchema);

export type SearchResults = z.infer<typeof SearchResultsSchema>;

/** Control characters the API refuses in search text. */
const CONTROL_CHARACTERS = /\p{Cc}/u;

/**
 * The search text as the API takes it: trimmed, at most `SEARCH_QUERY_MAX_LENGTH` characters, no control
 * characters. `null` when nothing is left to search for.
 */
export function cleanSearchText(text: string | readonly string[] | undefined): string | null {
  const value = typeof text === 'string' ? text : text?.[0];
  if (value === undefined) {
    return null;
  }
  const cleaned = value.replace(new RegExp(CONTROL_CHARACTERS.source, 'gu'), ' ').trim();
  if (cleaned === '') {
    return null;
  }
  return Array.from(cleaned).slice(0, SEARCH_QUERY_MAX_LENGTH).join('').trim();
}

/** A page of games matching the text, best first (`GET /v1/search`). */
export function searchGames(text: string, page?: number): Promise<SearchResults> {
  return apiRequest('/v1/search', { schema: SearchResultsSchema, query: { q: text, page } });
}

/** Up to eight games whose title is close to the text (`GET /v1/search/suggestions`). */
export async function searchSuggestions(
  text: string,
  signal?: AbortSignal,
): Promise<PublicGameSummary[]> {
  if (Array.from(text.trim()).length < SEARCH_SUGGESTION_MIN_LENGTH) {
    return [];
  }
  const answer = await apiRequest('/v1/search/suggestions', {
    schema: SearchSuggestionsSchema,
    query: { q: text.trim() },
    ...(signal === undefined ? {} : { signal }),
  });
  return answer.data;
}
