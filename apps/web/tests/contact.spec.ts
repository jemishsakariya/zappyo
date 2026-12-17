/**
 * P6-FE-07: the contact form at `/contact-us` on the real website and API, with the bot check faked
 * (`support/bot-check-fake.ts`, no request reaches Cloudflare). A message is stored as typed, markup
 * included; a refused bot check and a rate limit keep what was typed. The page has its metadata, its
 * breadcrumb and no accessibility violation.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';

import { uniqueEmail } from './support/account-state';
import { fakeBotCheck, PASSING_BOT_CHECK_TOKEN } from './support/bot-check-fake';
import { expect, test } from './support/csp-test';
import {
  contactMessagesFrom,
  forgetRateLimits,
  removeContactMessages,
} from './support/inbox-state';

const PATH = '/contact-us';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const emails: string[] = [];

type Message = { name: string; email: string; topic: string; subject: string; message: string };

function newMessage(label: string): Message {
  const email = uniqueEmail(`contact-${label}`);
  emails.push(email);
  return {
    name: 'Ada Lovelace',
    email,
    topic: 'A problem with a game',
    subject: 'Sound <i>stops</i>',
    message: 'The sound stops after level 2. <script>alert(1)</script> & more.',
  };
}

async function fillForm(page: Page, message: Message): Promise<void> {
  await page.getByLabel('Your name', { exact: true }).fill(message.name);
  await page.getByLabel('Your email', { exact: true }).fill(message.email);
  await page.getByLabel('Topic', { exact: true }).selectOption({ label: message.topic });
  await page.getByLabel('Subject', { exact: true }).fill(message.subject);
  await page.getByLabel('Message', { exact: true }).fill(message.message);
}

/** The form still holds what was typed. */
async function expectFormKept(page: Page, message: Message): Promise<void> {
  await expect(page.getByLabel('Your name', { exact: true })).toHaveValue(message.name);
  await expect(page.getByLabel('Your email', { exact: true })).toHaveValue(message.email);
  await expect(page.getByLabel('Topic', { exact: true })).toHaveValue('GAME_PROBLEM');
  await expect(page.getByLabel('Subject', { exact: true })).toHaveValue(message.subject);
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(message.message);
}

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

test.beforeEach(async () => {
  await forgetRateLimits(['contact']);
});

test.afterAll(async () => {
  await removeContactMessages(emails);
});

test('a message is sent with its markup as plain text, and the form can send another', async ({
  page,
}) => {
  const reached = await fakeBotCheck(page, 'pass');
  const violations = await watchForViolations(page);
  const message = newMessage('sent');
  await page.goto(PATH);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  await fillForm(page, message);

  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/contact'),
  );
  await page.getByRole('button', { name: 'Send message' }).click();
  const request = await sent;
  expect(request.headers()['idempotency-key']).toMatch(UUID);
  expect(request.postDataJSON()).toEqual({
    name: message.name,
    email: message.email,
    inquiryType: 'GAME_PROBLEM',
    subject: message.subject,
    message: message.message,
    botCheckToken: PASSING_BOT_CHECK_TOKEN,
  });

  await expect(
    page.getByText(
      `Thank you. Your message is on its way to the team. We will answer at ${message.email}.`,
    ),
  ).toBeVisible();
  // Typed markup is text: nothing of it became an element or ran.
  await expect(page.locator('main i, main script:not([type])')).toHaveCount(0);
  expect(await contactMessagesFrom(message.email)).toEqual([
    {
      name: message.name,
      subject: message.subject,
      message: message.message,
      inquiry_type: 'GAME_PROBLEM',
      status: 'NEW',
    },
  ]);

  await page.getByRole('button', { name: 'Send another message' }).click();
  await expect(page.getByLabel('Your name', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible();
  expect(reached).toEqual([]);
  expect(await violations()).toEqual([]);
});

test('a refused bot check keeps what was typed and stores nothing', async ({ page }) => {
  const reached = await fakeBotCheck(page, 'fail');
  const message = newMessage('refused');
  await page.goto(PATH);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  await fillForm(page, message);
  await page.getByRole('button', { name: 'Send message' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'The security check did not pass. It runs again: wait for it, then try again.',
  );
  await expectFormKept(page, message);
  expect(await contactMessagesFrom(message.email)).toEqual([]);
  expect(reached).toEqual([]);
});

test('a rate limit says how long to wait and keeps what was typed', async ({ page }) => {
  await fakeBotCheck(page, 'pass');
  // Answered here: the real limit (5 an hour) is shared by every test from this address.
  await page.route('**/api/v1/contact', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 429,
          headers: { 'retry-after': '1500' },
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'test' },
          }),
        })
      : route.fallback(),
  );
  const message = newMessage('limited');
  await page.goto(PATH);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  await fillForm(page, message);
  await page.getByRole('button', { name: 'Send message' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Too many tries. Try again in 25 minutes.',
  );
  await expectFormKept(page, message);
});

test('the fields say what they need, and the first one to fix gets focus', async ({ page }) => {
  await fakeBotCheck(page, 'pass');
  await page.goto(PATH);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByLabel('Your name', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Your name', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByText('Choose a topic.')).toBeVisible();
});

test('has its title, description, canonical address and breadcrumb', async ({ page }) => {
  await fakeBotCheck(page, 'pass');
  const response = await page.goto(PATH);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: 'Contact us' })).toBeVisible();
  await expect(page).toHaveTitle(/^Contact us/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/contact-us$/);
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumb.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await expect(breadcrumb).toContainText('Contact us');
  const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(jsonLd.some((text) => text.includes('"BreadcrumbList"'))).toBe(true);
});

for (const theme of ['dark', 'light']) {
  test(`has no accessibility violations in the ${theme} theme, with the field messages shown`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Headless Firefox crashes while axe reads the form with its field messages; Chromium and WebKit check it (P8-FE-05).',
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fakeBotCheck(page, 'pass');
    await page.goto(PATH);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await expect(page.getByText('Security check (test)')).toBeVisible();
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText('Choose a topic.')).toBeVisible();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}
