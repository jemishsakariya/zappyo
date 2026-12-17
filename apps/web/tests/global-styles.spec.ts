/**
 * P1-FE-04: fonts and global styles. The fonts must come from our own server, and the base rules
 * (focus ring, reduced motion) must apply on every page.
 */
import { expect, test } from './support/csp-test';

test('every request of the page goes to our own origin (no third-party font host)', async ({
  page,
  baseURL,
}) => {
  const requestedUrls: string[] = [];
  page.on('request', (request) => requestedUrls.push(request.url()));

  // A page with the whole shell and no game images: other tests give the homepage games whose images come
  // from the media host, which is not a font host.
  await page.goto('/favorites');
  await page.evaluate(() => document.fonts.ready);

  const foreignUrls = requestedUrls.filter((url) => new URL(url).origin !== baseURL);
  expect(foreignUrls).toEqual([]);
  expect(requestedUrls.some((url) => url.includes('fonts.googleapis.com'))).toBe(false);
  expect(requestedUrls.some((url) => url.includes('fonts.gstatic.com'))).toBe(false);
  expect(requestedUrls.some((url) => url.endsWith('.woff2'))).toBe(true);
});

test('body text uses Bricolage Grotesque and mono labels use JetBrains Mono', async ({ page }) => {
  // The component gallery always has mono labels; the homepage's depend on its sections.
  await page.goto('/internal/gallery');
  await page.evaluate(() => document.fonts.ready);

  const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  const labelFont = await page
    .locator('.label-mono')
    .first()
    .evaluate((element) => getComputedStyle(element).fontFamily);

  expect(bodyFont).toMatch(/bricolage/i);
  expect(labelFont).toMatch(/jetbrains/i);

  const loadedFamilies = await page.evaluate(() =>
    [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family),
  );
  expect(loadedFamilies.join(' ')).toMatch(/bricolage/i);
  expect(loadedFamilies.join(' ')).toMatch(/jetbrains/i);
});

test('a focusable element shows the accent focus ring when reached with Tab', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Phones have no Tab key.');
  await page.goto('/');
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = '/';
    link.textContent = 'A test link';
    document.body.prepend(link);
  });

  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  await expect(focused).toHaveText('A test link');

  const ring = await focused.evaluate((element) => {
    const style = getComputedStyle(element);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim();
    const probe = document.createElement('span');
    probe.style.color = accent;
    document.body.append(probe);
    const accentColor = getComputedStyle(probe).color;
    probe.remove();
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineOffset: style.outlineOffset,
      outlineColor: style.outlineColor,
      accentColor,
    };
  });
  expect(ring.outlineStyle).toBe('solid');
  expect(ring.outlineWidth).toBe('2px');
  expect(ring.outlineOffset).toBe('2px');
  expect(ring.outlineColor).toBe(ring.accentColor);
});

test.describe('motion', () => {
  test('the theme change is animated by default', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const duration = await page.evaluate(() => getComputedStyle(document.body).transitionDuration);
    expect(duration).toBe('0.2s');
  });

  test('no transition runs when the visitor asks for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const duration = await page.evaluate(() => getComputedStyle(document.body).transitionDuration);
    expect(duration).toBe('0s');
  });
});
