/**
 * Google's tag (`gtag.js`) answered by an empty script, for the analytics and consent tests: no test ever
 * reaches Google. The page's own `gtag` (the Consent Mode snippet) still queues every command in
 * `dataLayer`, where the tests read them.
 */
import type { Page } from '@playwright/test';

/** Every request for the Google tag. */
const GOOGLE_TAG = 'https://www.googletagmanager.com/**';

/** Answers the Google tag with an empty script and records each request. */
export async function fakeGoogleTag(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route(GOOGLE_TAG, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: '', contentType: 'text/javascript' });
  });
  return asked;
}

/** The `gtag(…)` commands in `dataLayer` whose first two arguments are these, with their third as JSON. */
async function gtagCommands(page: Page, command: string, name: string): Promise<string[]> {
  return page.evaluate(
    ([wantedCommand, wantedName]) => {
      const layer: unknown = Reflect.get(window, 'dataLayer');
      if (!Array.isArray(layer)) {
        return [];
      }
      // Each entry is the `arguments` of one `gtag(…)` call.
      return layer.flatMap((entry: unknown) => {
        if (typeof entry !== 'object' || entry === null) {
          return [];
        }
        const matches =
          Reflect.get(entry, 0) === wantedCommand && Reflect.get(entry, 1) === wantedName;
        return matches ? [JSON.stringify(Reflect.get(entry, 2))] : [];
      });
    },
    [command, name],
  );
}

/** The `page_view` commands the page gave Google's tag. */
export function googlePageViews(page: Page): Promise<string[]> {
  return gtagCommands(page, 'event', 'page_view');
}

/** The Consent Mode updates the page gave Google's tags (`gtag('consent', 'update', …)`). */
export function consentModeUpdates(page: Page): Promise<string[]> {
  return gtagCommands(page, 'consent', 'update');
}
