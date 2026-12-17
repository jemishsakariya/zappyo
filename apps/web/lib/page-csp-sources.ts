/*
 * The Content Security Policy sources of the site's forms (decision 0028 section 8, changed by FE-0034):
 *
 * - The bot-check widget (Turnstile, decision 0029) loads its script and frame from Cloudflare for the
 *   protected forms: the submission form and its resend on the verify page, the contact form,
 *   registration, and the report dialog of every game page.
 * - Upload parts go from the browser straight to storage from the submission form and the status page (a
 *   new upload after changes are requested).
 *
 * Every page carries them, not only the pages with those forms. A policy belongs to the document, and a
 * click on one of our links changes the page inside the same document (Next.js's client navigation): a
 * visitor who opens the homepage and then follows "Contact us" still has the homepage's policy. While the
 * policy was report-only that changed nothing; enforced, it would block the widget and the uploads after
 * such a click (found by P8-FE-07).
 */
import type { PageCspSources } from '@/lib/security-headers';

/** Where the Turnstile widget's script and frame come from. */
export const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com';

/** The sources every page adds for the forms: the widget's origin, and the storage upload origin. */
export function formCspSources({
  storageUploadOrigin,
}: {
  storageUploadOrigin: string;
}): PageCspSources {
  return {
    scriptSources: [BOT_CHECK_ORIGIN],
    frameSources: [BOT_CHECK_ORIGIN],
    connectSources: [storageUploadOrigin],
  };
}
