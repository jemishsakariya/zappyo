/**
 * The axe scanner every admin test uses. It is `@axe-core/playwright`'s `AxeBuilder` with two changes.
 *
 * Next.js streams the page's `<title>` after the content, so a scan started early can report
 * `document-title` on a page that has one. The scan first waits a moment for a title; a page that never
 * gets one is still reported.
 *
 * Axe reads ARIA element reflection (`element.ariaLabelledByElements` and its siblings) before it falls
 * back to the `aria-*` attributes. In Playwright's Firefox 159 that read crashes the page's process
 * (signal 11) on our server-rendered screens, for example a `<section aria-labelledby>` on the dashboard.
 * The panel never sets those properties, so on Firefox the scan removes them from the page first and axe
 * reads the same references from the attributes. Every rule still runs. Remove this once Playwright's
 * Firefox no longer crashes on the dashboard scan.
 */
import { AxeBuilder as BaseAxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** The ARIA properties that reflect `aria-*` id references as elements. */
const REFLECTED_ELEMENT_PROPERTIES = [
  'ariaActiveDescendantElement',
  'ariaControlsElements',
  'ariaDescribedByElements',
  'ariaDetailsElements',
  'ariaErrorMessageElements',
  'ariaFlowToElements',
  'ariaLabelledByElements',
  'ariaOwnsElements',
];

/** How long a scan waits for the streamed `<title>`. */
const TITLE_WAIT_MS = 5_000;

export class AxeBuilder extends BaseAxeBuilder {
  readonly #page: Page;

  constructor(options: { page: Page }) {
    super(options);
    this.#page = options.page;
  }

  override async analyze(): ReturnType<BaseAxeBuilder['analyze']> {
    await this.#page
      .waitForFunction(() => document.title !== '', undefined, { timeout: TITLE_WAIT_MS })
      .catch(() => undefined);
    if (this.#page.context().browser()?.browserType().name() === 'firefox') {
      await this.#page.evaluate((names) => {
        for (const name of names) {
          Reflect.deleteProperty(Element.prototype, name);
        }
      }, REFLECTED_ELEMENT_PROPERTIES);
    }
    return super.analyze();
  }
}
