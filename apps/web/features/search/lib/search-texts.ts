/** The search page's fixed banner hue (prototype-reference.md section 3). */
export const SEARCH_HUE = 275;

/** The count line under the search page's title. */
export function searchResultsCount(total: number): string {
  if (total === 0) {
    return 'No games found.';
  }
  return total === 1
    ? '1 game found.'
    : `${new Intl.NumberFormat('en').format(total)} games found.`;
}
