import type { Page } from '@playwright/test';

/**
 * Records every Content Security Policy violation the page reports, and every console message about the
 * policy. Call before the first navigation; call the returned function to read what was seen.
 */
export async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  const consoleProblems: string[] = [];
  page.on('console', (message) => {
    if (/content security policy|permissions-policy/i.test(message.text())) {
      consoleProblems.push(message.text());
    }
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`);
    });
  });
  return async () => [
    ...consoleProblems,
    ...(await page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : [];
    })),
  ];
}
