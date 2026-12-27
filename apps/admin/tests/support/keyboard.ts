/**
 * Driving the panel with the keyboard alone (P8-AD-03): `tabTo` presses Tab until a control has focus and
 * checks on the way that every control focus lands on shows a focus ring (kyp/adminpanel/ui-ux.md section
 * 13), the way a keyboard user finds their place on the page.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The element that has focus, as a short description, and whether a focus ring is drawn for it. */
export type FocusStop = { description: string; hasRing: boolean };

/**
 * What has focus now, or `null` when nothing does (focus on the page itself). A ring counts when the
 * element draws an outline or a ring as a box shadow, on itself or on its `::before` or `::after` (a card
 * whose whole area is the link), or when the frame around it draws an outline: the label of a visually
 * hidden control (the device radios of the preview) or a nearer wrapper (the rich-text editor's frame).
 * Ancestors count only by their outline, which the panel uses for focus alone, not by a box shadow, which
 * cards use for depth. A frame counts as ringed: what has focus inside it is the game's.
 */
export async function focusStop(page: Page): Promise<FocusStop | null> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (element === null || element === document.body || element === document.documentElement) {
      return null;
    }
    const outlines = (node: Element, pseudo?: string): boolean => {
      const style = getComputedStyle(node, pseudo);
      return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
    };
    const labels = element instanceof HTMLInputElement ? element.labels : null;
    const name = [
      element.getAttribute('aria-label'),
      labels?.[0]?.textContent,
      element.getAttribute('type'),
      element.textContent,
    ]
      .map((part) => part?.trim() ?? '')
      .filter((part) => part !== '')
      .join(' ')
      .slice(0, 60);
    const description = `<${element.tagName.toLowerCase()}> ${name}`;
    if (element.tagName === 'IFRAME') {
      return { description, hasRing: true };
    }
    const own =
      outlines(element) ||
      getComputedStyle(element).boxShadow !== 'none' ||
      outlines(element, '::before') ||
      outlines(element, '::after');
    const frames: Element[] = [];
    for (
      let node = element.parentElement;
      node !== null && frames.length < 3;
      node = node.parentElement
    ) {
      frames.push(node);
    }
    const label = element.closest('label');
    if (label !== null) {
      frames.push(label);
    }
    return { description, hasRing: own || frames.some((frame) => outlines(frame)) };
  });
}

/** Whether `target` has focus. */
export async function isFocused(target: Locator): Promise<boolean> {
  return target.evaluate((node) => node === document.activeElement);
}

/**
 * Presses Tab until `target` has focus, at most `limit` times, and fails on the first stop that shows no
 * focus ring. It presses Shift+Tab when `target` comes before the focus in the page, or with `backwards`.
 */
export async function tabTo(
  page: Page,
  target: Locator,
  { backwards, limit = 80 }: { backwards?: boolean; limit?: number } = {},
): Promise<void> {
  await expect(target).toBeAttached();
  const goBack = backwards ?? (await comesBeforeFocus(target));
  const key = goBack ? 'Shift+Tab' : 'Tab';
  const stops: string[] = [(await focusStop(page))?.description ?? '(the page)'];
  for (let presses = 0; presses < limit; presses += 1) {
    await page.keyboard.press(key);
    const stop = await focusStop(page);
    stops.push(stop?.description ?? '(the page)');
    if (stop !== null) {
      expect(stop.hasRing, `the focus ring of ${stop.description}`).toBe(true);
    }
    if (await isFocused(target)) {
      return;
    }
  }
  throw new Error(
    `${String(limit)} presses of ${key} never reached ${target.toString()}. Focus went: ${stops
      .slice(0, 30)
      .join(' → ')}`,
  );
}

/**
 * Whether `target` comes before the element that has focus, in the page's order. Tab then goes backwards:
 * Firefox and WebKit leave the page for the browser's own controls after its last stop, where Chromium
 * starts again at the top.
 */
async function comesBeforeFocus(target: Locator): Promise<boolean> {
  return target.evaluate((node) => {
    const focused = document.activeElement;
    if (focused === null || focused === document.body || focused === node) {
      return false;
    }
    return (node.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
}

/** Tabs to `target` and presses `key` on it (Enter by default). */
export async function activate(page: Page, target: Locator, key = 'Enter'): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

/** Tabs to a select and opens its list, where the panel draws one (Chrome, Edge, Safari 27; FE-0038). */
async function openDrawnList(page: Page, select: Locator): Promise<boolean> {
  await tabTo(page, select);
  if (!(await page.evaluate(() => CSS.supports('appearance: base-select')))) {
    return false;
  }
  await page.keyboard.press('Space');
  await expect(select.locator('option:focus')).toBeVisible();
  return true;
}

/** Picks the option after the chosen one: in the open list, or in Firefox on the closed select. */
export async function pickNextOption(page: Page, select: Locator): Promise<void> {
  const isOpen = await openDrawnList(page, select);
  await page.keyboard.press('ArrowDown');
  if (isOpen) {
    await page.keyboard.press('Enter');
  }
}

/** Picks an option by typing its name: in the open list, or in Firefox on the closed select. */
export async function pickByTyping(page: Page, select: Locator, name: string): Promise<void> {
  const isOpen = await openDrawnList(page, select);
  await page.keyboard.type(name);
  if (isOpen) {
    await expect(select.locator('option:focus')).toHaveText(name);
    await page.keyboard.press('Enter');
  }
  await expect(select.locator('option:checked')).toHaveText(name);
}
