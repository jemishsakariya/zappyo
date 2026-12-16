import { SubmissionTokenSchema } from '@zappyo/validation';

/*
 * The developer pages' emailed links carry a token in `?token=` (backend BE-0029). The page reads it once,
 * then takes it out of the address bar (decision 0028 section 8), so it is not left in the history, a
 * bookmark, a shared address or a `Referer` header. It stays in the page's memory only.
 */

/** The address bar parts this needs: `window.location` and `window.history` in the browser. */
export type AddressBar = {
  location: Pick<Location, 'href'>;
  history: Pick<History, 'replaceState' | 'state'>;
};

/**
 * Reads `token` from the address and removes it, keeping the path, the other query values and the
 * fragment. `null` when the address has none.
 */
export function takeTokenFromAddress({ location, history }: AddressBar): string | null {
  const url = new URL(location.href);
  const token = url.searchParams.get('token');
  if (token === null) {
    return null;
  }
  url.searchParams.delete('token');
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  return token;
}

/** Whether `token` has a token's shape; one that does not is never sent to the API. */
export function isTokenShaped(token: string | null): token is string {
  return token !== null && SubmissionTokenSchema.safeParse(token).success;
}
