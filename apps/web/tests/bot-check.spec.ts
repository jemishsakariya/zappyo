/**
 * P6-FE-04 (partly): the bot-check widget of the public forms (decision 0029) in a real browser, on the
 * gallery's demo form, with Turnstile faked (`support/bot-check-fake.ts`): no request reaches Cloudflare.
 * The page's policy allows the widget's origin, and nothing breaks it.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';

import {
  FAILING_BOT_CHECK_TOKEN,
  fakeBotCheck,
  PASSING_BOT_CHECK_TOKEN,
} from './support/bot-check-fake';
import { expect, test } from './support/csp-test';

const DEMO_PATH = '/internal/gallery/bot-check';
const CSP_HEADER = 'content-security-policy';
const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com';

/** Records every CSP violation the page reports. */
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`);
    });
  });
  return () =>
    page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : [];
    });
}

test('the widget loads on demand, passes with the dummy token and resets after a refusal', async ({
  page,
}) => {
  const reached = await fakeBotCheck(page, 'pass');
  const violations = await watchForViolations(page);
  const response = await page.goto(DEMO_PATH);
  const policy = response?.headers()[CSP_HEADER] ?? '';
  expect(policy).toMatch(new RegExp(`script-src [^;]*${BOT_CHECK_ORIGIN}`));
  expect(policy).toMatch(new RegExp(`frame-src [^;]*${BOT_CHECK_ORIGIN}`));

  await expect(page.getByText('Security check (test)')).toBeVisible();
  await expect(page.getByTestId('bot-check-token')).toHaveText(PASSING_BOT_CHECK_TOKEN);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();

  await page.getByRole('button', { name: 'The API refused' }).click();
  await expect(page.getByTestId('bot-check-token')).toHaveText(PASSING_BOT_CHECK_TOKEN);
  await expect(page.locator('[data-fake-bot-check]')).toHaveCount(1);

  expect(reached).toEqual([]);
  expect(await violations()).toEqual([]);
});

test('a failing check gives a token the API refuses', async ({ page }) => {
  const reached = await fakeBotCheck(page, 'fail');
  await page.goto(DEMO_PATH);
  await expect(page.getByTestId('bot-check-token')).toHaveText(FAILING_BOT_CHECK_TOKEN);
  expect(reached).toEqual([]);
});

test('a blocked script shows a clear message, and Try again loads it once it is reachable', async ({
  page,
}) => {
  const reached = await fakeBotCheck(page, 'unreachable');
  await page.goto(DEMO_PATH);
  const alert = page.getByRole('alert').filter({ hasText: 'The security check could not load.' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('hello@zappyo.games');
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await fakeBotCheck(page, 'pass');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('bot-check-token')).toHaveText(PASSING_BOT_CHECK_TOKEN);
  await expect(alert).toBeHidden();
  expect(reached).toEqual([]);
});

test('the widget and its message pass axe in both themes', async ({ page }) => {
  // The theme changes with a transition; without motion axe reads the final colours.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeBotCheck(page, 'unreachable');
  await page.goto(DEMO_PATH);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    const results = await new AxeBuilder({ page }).include('[data-bot-check]').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
