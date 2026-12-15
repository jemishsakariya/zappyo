/**
 * The public search resources, `GET /v1/search` and `GET /v1/search/suggestions` (kyp/backend/api-design.md,
 * search; decision BE-0015). Both answer with the same game tiles as the game lists.
 */
import { z } from 'zod';

import { PaginationQuerySchema } from '../common/pagination.js';
import { PublicGameSummarySchema } from '../games/public-game.schemas.js';

/** The longest search text, after trimming. The website's search box uses the same limit. */
export const SEARCH_QUERY_MAX_LENGTH = 100;
/** Suggestions start from this many characters; a shorter text gets none. */
export const SEARCH_SUGGESTION_MIN_LENGTH = 2;
/** The most suggestions one answer gives. */
export const SEARCH_SUGGESTIONS_MAX = 8;

// eslint-disable-next-line no-control-regex -- the point is to refuse control characters.
const NO_CONTROL_CHARACTERS = /^[^\u0000-\u001f\u007f]*$/;

/**
 * The search text: trimmed, at most `SEARCH_QUERY_MAX_LENGTH` characters, no control characters (PostgreSQL
 * text cannot hold a NUL). Missing or blank means "no search": an empty answer, not an error.
 */
export const SearchTextSchema = z
  .string()
  .trim()
  .max(SEARCH_QUERY_MAX_LENGTH)
  .regex(NO_CONTROL_CHARACTERS, 'The search text cannot contain control characters.')
  .default('');

/** `GET /v1/search?q=&page=&pageSize=`: public games matching `q`, best match first. */
export const SearchQuerySchema = PaginationQuerySchema.extend({ q: SearchTextSchema });

/** `GET /v1/search/suggestions?q=`: a few public games whose title is close to `q`, typos allowed. */
export const SearchSuggestionsQuerySchema = z.object({ q: SearchTextSchema });

export const SearchSuggestionsSchema = z.object({
  data: z.array(PublicGameSummarySchema).max(SEARCH_SUGGESTIONS_MAX),
});

export type SearchQuery = z.infer<typeof SearchQuerySchema>;
export type SearchSuggestionsQuery = z.infer<typeof SearchSuggestionsQuerySchema>;
export type SearchSuggestions = z.infer<typeof SearchSuggestionsSchema>;
