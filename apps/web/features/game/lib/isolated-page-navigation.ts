/**
 * The rules that keep an isolated game page in a document of its own (FE-0035). A page's headers belong
 * to its document, and Next.js's client navigation changes the page inside the same document. So:
 *
 * - arriving on an isolated game page by client navigation keeps the old, not isolated, document: the page
 *   loads itself again (`documentWasLoadedAt`);
 * - leaving it by a link would carry the isolation to the next page: our links on it load the next page as
 *   a new document instead (`fullLoadTargetOf`);
 * - leaving it any other way (a search sent from the header) loads the new page again once it shows.
 *
 * `keepIsolatedPageInItsDocument` puts the three together for `CrossOriginIsolatedPage`.
 */

/** The part of a click the rule reads, so it can be tested without a browser. */
export interface LinkClick {
  readonly button: number;
  readonly defaultPrevented: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly target: EventTarget | null;
}

/** Where the page is: `window.location`. */
export interface PageLocation {
  readonly href: string;
  readonly origin: string;
  readonly pathname: string;
}

/**
 * Whether this document was loaded for `pathname`: its navigation entry names the address the browser
 * loaded. A browser without one counts as loaded here, so the page never loads itself again in a loop.
 */
export function documentWasLoadedAt(
  pathname: string,
  navigationEntries: readonly { readonly name: string }[],
): boolean {
  const [entry] = navigationEntries;
  if (entry === undefined) {
    return true;
  }
  try {
    return new URL(entry.name).pathname === pathname;
  } catch {
    return true;
  }
}

/**
 * The address to load as a new document for a click on one of our links, or `null` when the browser or
 * another handler deals with it: not a plain left click, a link that opens elsewhere or downloads, another
 * site, or a jump within this page.
 */
export function fullLoadTargetOf(click: LinkClick, location: PageLocation): string | null {
  if (
    click.defaultPrevented ||
    click.button !== 0 ||
    click.altKey ||
    click.ctrlKey ||
    click.metaKey ||
    click.shiftKey ||
    !(click.target instanceof Element)
  ) {
    return null;
  }
  const link = click.target.closest('a[href]');
  if (link === null || link.hasAttribute('download')) {
    return null;
  }
  const opensIn = link.getAttribute('target');
  if (opensIn !== null && opensIn !== '' && opensIn !== '_self') {
    return null;
  }
  let target: URL;
  try {
    target = new URL(link.getAttribute('href') ?? '', location.href);
  } catch {
    return null;
  }
  if (target.origin !== location.origin) {
    return null;
  }
  const current = new URL(location.href);
  if (
    target.hash !== '' &&
    target.pathname === current.pathname &&
    target.search === current.search
  ) {
    return null;
  }
  return target.href;
}

/** The part of `window` the page uses, so the rules can be tested with a stand-in. */
export interface IsolatedPageWindow {
  readonly location: PageLocation & {
    readonly reload: () => void;
    readonly assign: (url: string) => void;
  };
  readonly performance: {
    readonly getEntriesByType: (type: 'navigation') => readonly { readonly name: string }[];
  };
  readonly addEventListener: (
    type: 'click',
    listener: (event: MouseEvent) => void,
    options: { capture: boolean },
  ) => void;
  readonly removeEventListener: (
    type: 'click',
    listener: (event: MouseEvent) => void,
    options: { capture: boolean },
  ) => void;
  readonly setTimeout: (handler: () => void, delayMs: number) => unknown;
}

/**
 * Keeps an isolated game page in the document its headers came with, from when the page shows until it
 * goes; returns what to run when it goes.
 */
export function keepIsolatedPageInItsDocument(page: IsolatedPageWindow): () => void {
  const isolatedPath = page.location.pathname;
  if (!documentWasLoadedAt(isolatedPath, page.performance.getEntriesByType('navigation'))) {
    page.location.reload();
    return () => undefined;
  }
  const onClick = (event: MouseEvent): void => {
    const target = fullLoadTargetOf(event, page.location);
    if (target !== null) {
      // Next.js's link sees the click as handled and leaves it to us.
      event.preventDefault();
      page.location.assign(target);
    }
  };
  // On the window and while capturing: before React and Next.js's links see the click.
  page.addEventListener('click', onClick, { capture: true });
  return () => {
    page.removeEventListener('click', onClick, { capture: true });
    // Left without one of our links: the address has changed once the next page shows.
    page.setTimeout(() => {
      if (page.location.pathname !== isolatedPath) {
        page.location.reload();
      }
    }, 0);
  };
}
