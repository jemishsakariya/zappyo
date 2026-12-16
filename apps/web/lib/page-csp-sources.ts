/*
 * The Content Security Policy sources a page adds for itself (decision 0028 section 8). Only the pages
 * that need them get them, so a script or an upload host cannot be used anywhere else:
 *
 * - The bot-check widget (Turnstile, decision 0029) loads its script and frame from Cloudflare on the
 *   pages with a protected form: the submission form and its resend on the verify page, the contact form,
 *   registration, and every game page (the report dialog).
 * - Upload parts go from the browser straight to storage on the developer pages that upload: the
 *   submission form and the status page (a new upload after changes are requested).
 */
import { routes } from '@/lib/routes';
import { NO_PAGE_SOURCES, type PageCspSources } from '@/lib/security-headers';

/** Where the Turnstile widget's script and frame come from. */
export const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com';

/** The gallery's demo of the widget (tests/bot-check.spec.ts); it answers only while the gallery is on. */
export const BOT_CHECK_GALLERY_PATH = '/internal/gallery/bot-check';

const BOT_CHECK_PAGES: ReadonlySet<string> = new Set([
  routes.submitGame(),
  routes.submitGameVerify(),
  routes.contactUs(),
  routes.register(),
  BOT_CHECK_GALLERY_PATH,
]);

const UPLOAD_PAGES: ReadonlySet<string> = new Set([routes.submitGame(), routes.submitGameStatus()]);

/** `/games/{slug}`: one game's page (not the `/games` list). */
function isGamePage(pathname: string): boolean {
  const prefix = `${routes.games()}/`;
  return pathname.startsWith(prefix) && !pathname.slice(prefix.length).includes('/');
}

/** The path without a trailing slash (but `/` stays `/`). */
function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** The sources the page at `pathname` adds to the policy; `NO_PAGE_SOURCES` for most pages. */
export function pageCspSources(
  pathname: string,
  { storageUploadOrigin }: { storageUploadOrigin: string },
): PageCspSources {
  const path = withoutTrailingSlash(pathname);
  const hasBotCheck = BOT_CHECK_PAGES.has(path) || isGamePage(path);
  const uploads = UPLOAD_PAGES.has(path);
  if (!hasBotCheck && !uploads) {
    return NO_PAGE_SOURCES;
  }
  const botCheckSources = hasBotCheck ? [BOT_CHECK_ORIGIN] : [];
  return {
    scriptSources: botCheckSources,
    frameSources: botCheckSources,
    connectSources: uploads ? [storageUploadOrigin] : [],
  };
}
