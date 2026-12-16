import type { Page } from '@playwright/test';

/** WCAG 2.5.5 and the design system: the smallest tap area. */
const MIN_TARGET = 44;

/**
 * The visible controls whose 44×44px square, centred on the control, is not all theirs: each is scrolled to
 * the middle of the window and the square's centre and corners are hit-tested. `scope` limits the check to
 * the controls inside the elements it selects.
 */
export async function smallTargets(page: Page, scope = ':root'): Promise<string[]> {
  return page.evaluate(
    ({ size, scope }) => {
      const controls = [
        ...document.querySelectorAll<HTMLElement>(
          `${scope} :is(a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"])`,
        ),
      ].filter(
        (control) =>
          control.checkVisibility({ visibilityProperty: true }) &&
          !control.closest('[inert], [aria-hidden="true"]') &&
          // The skip link is off-screen until it has focus.
          !control.matches('.sr-only'),
      );
      const problems: string[] = [];
      for (const control of controls) {
        control.scrollIntoView({ block: 'center', inline: 'center' });
        const box = control.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const half = size / 2 - 1;
        const points = [
          [x, y],
          [x - half, y - half],
          [x + half, y - half],
          [x - half, y + half],
          [x + half, y + half],
        ] as const;
        const isTheirs = points.every(([px, py]) => {
          const hit = document.elementFromPoint(px, py);
          return hit !== null && control.contains(hit);
        });
        if (!isTheirs) {
          const name = (control.getAttribute('aria-label') ?? control.textContent ?? '').trim();
          problems.push(
            `${control.tagName.toLowerCase()} "${name.slice(0, 40)}" ${String(Math.round(box.width))}×${String(Math.round(box.height))}`,
          );
        }
      }
      return [...new Set(problems)];
    },
    { size: MIN_TARGET, scope },
  );
}
