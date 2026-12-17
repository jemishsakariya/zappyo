/**
 * The website's Playwright `test`, with one automatic check (P8-FE-07): no page of the test may break the
 * Content Security Policy. Every page of the test's browser context reports each `securitypolicyviolation`
 * of its top-level document, and the test fails at its end when there was one. The policy is enforced, so
 * a violation is something the page really could not do.
 *
 * A test that causes a violation on purpose (framing the site from another origin) opts out with
 * `test.use({ cspViolationsAllowed: true })`. Contexts a test makes itself with `browser.newContext()` are
 * not watched; the pages of the standard `page` and `context` fixtures are.
 */
import { expect, test as base } from '@playwright/test';

/** The name of the function each page calls to report a violation. */
const REPORT_BINDING = '__zappyoReportCspViolation';

type CspOptions = {
  /** Lets this test's pages break the policy (default: no). */
  cspViolationsAllowed: boolean;
};

type CspFixtures = {
  cspViolationWatch: undefined;
};

export const test = base.extend<CspOptions & CspFixtures>({
  cspViolationsAllowed: [false, { option: true }],
  cspViolationWatch: [
    async ({ context, cspViolationsAllowed }, use) => {
      const violations: string[] = [];
      await context.exposeBinding(REPORT_BINDING, (_source, text: unknown) => {
        violations.push(String(text));
      });
      await context.addInitScript((binding) => {
        // Only our own pages: a game's frame has a policy of its own (kyp/frontend/game-player.md).
        if (window !== window.top) {
          return;
        }
        document.addEventListener('securitypolicyviolation', (event) => {
          const report: unknown = Reflect.get(window, binding);
          if (typeof report === 'function') {
            const blocked = event.blockedURI === '' ? 'inline' : event.blockedURI;
            void Reflect.apply(report, window, [
              `${location.pathname}: ${event.effectiveDirective} blocked ${blocked}`,
            ]);
          }
        });
      }, REPORT_BINDING);
      await use(undefined);
      if (!cspViolationsAllowed) {
        expect(violations, 'Content Security Policy violations on the test’s pages').toEqual([]);
      }
    },
    { auto: true },
  ],
});

export { expect };
