import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  documentWasLoadedAt,
  fullLoadTargetOf,
  keepIsolatedPageInItsDocument,
  type IsolatedPageWindow,
  type LinkClick,
} from './isolated-page-navigation';

const HERE = 'https://zappyo.test/games/threaded-racer';
const LOCATION = {
  href: HERE,
  origin: 'https://zappyo.test',
  pathname: '/games/threaded-racer',
};

afterEach(() => {
  document.body.innerHTML = '';
});

/** A link in the page, and the element inside it that was clicked. */
function linkTo(href: string, attributes: Record<string, string> = {}): Element {
  const link = document.createElement('a');
  link.setAttribute('href', href);
  for (const [name, value] of Object.entries(attributes)) {
    link.setAttribute(name, value);
  }
  const label = document.createElement('span');
  label.textContent = 'Racing';
  link.append(label);
  document.body.append(link);
  return label;
}

function click(target: EventTarget | null, changes: Partial<LinkClick> = {}): LinkClick {
  return {
    button: 0,
    defaultPrevented: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    target,
    ...changes,
  };
}

describe('documentWasLoadedAt', () => {
  it('is true when the document was loaded for this path, whatever its query', () => {
    expect(documentWasLoadedAt('/games/threaded-racer', [{ name: `${HERE}?from=home` }])).toBe(
      true,
    );
  });

  it('is false when a link brought the page into a document loaded for another page', () => {
    expect(
      documentWasLoadedAt('/games/threaded-racer', [
        { name: 'https://zappyo.test/category/racing' },
      ]),
    ).toBe(false);
  });

  it('is true without a navigation entry, or with one it cannot read, so it never loops', () => {
    expect(documentWasLoadedAt('/games/threaded-racer', [])).toBe(true);
    expect(documentWasLoadedAt('/games/threaded-racer', [{ name: 'not an address' }])).toBe(true);
  });
});

describe('fullLoadTargetOf', () => {
  it('loads one of our pages as a new document, for a plain left click inside a link', () => {
    expect(fullLoadTargetOf(click(linkTo('/category/racing')), LOCATION)).toBe(
      'https://zappyo.test/category/racing',
    );
    expect(fullLoadTargetOf(click(linkTo('/search?q=cars', { target: '_self' })), LOCATION)).toBe(
      'https://zappyo.test/search?q=cars',
    );
    expect(fullLoadTargetOf(click(linkTo(HERE)), LOCATION)).toBe(HERE);
  });

  it.each([
    ['a click another handler took', click(null, { defaultPrevented: true })],
    ['a middle click', click(null, { button: 1 })],
    ['a click with Ctrl', click(null, { ctrlKey: true })],
    ['a click with Cmd', click(null, { metaKey: true })],
    ['a click with Shift', click(null, { shiftKey: true })],
    ['a click with Alt', click(null, { altKey: true })],
  ])('leaves %s to the browser', (_name, base) => {
    expect(fullLoadTargetOf({ ...base, target: linkTo('/category/racing') }, LOCATION)).toBeNull();
  });

  it('leaves clicks outside links, and links that open elsewhere, download or leave the site', () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    expect(fullLoadTargetOf(click(outside), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(null), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(linkTo('/rules.pdf', { download: '' })), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(linkTo('/about', { target: '_blank' })), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(linkTo('https://example.com/')), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(linkTo('http://[bad')), LOCATION)).toBeNull();
  });

  it('leaves a jump within this page to the browser', () => {
    expect(fullLoadTargetOf(click(linkTo('#how-to-play')), LOCATION)).toBeNull();
    expect(fullLoadTargetOf(click(linkTo('/category/racing#top')), LOCATION)).toBe(
      'https://zappyo.test/category/racing#top',
    );
  });
});

/** A stand-in window: its address, navigation entry, click listeners and timers. */
function fakeWindow(loadedAt: string): {
  page: IsolatedPageWindow;
  reload: ReturnType<typeof vi.fn>;
  assign: ReturnType<typeof vi.fn>;
  listeners: ((event: MouseEvent) => void)[];
  timers: (() => void)[];
  goTo: (pathname: string) => void;
} {
  const reload = vi.fn();
  const assign = vi.fn();
  const listeners: ((event: MouseEvent) => void)[] = [];
  const timers: (() => void)[] = [];
  const location = { ...LOCATION, reload, assign };
  const page: IsolatedPageWindow = {
    location,
    performance: { getEntriesByType: () => [{ name: loadedAt }] },
    addEventListener: (_type, listener, options) => {
      expect(options).toEqual({ capture: true });
      listeners.push(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.splice(listeners.indexOf(listener), 1);
    },
    setTimeout: (handler) => {
      timers.push(handler);
      return timers.length;
    },
  };
  return {
    page,
    reload,
    assign,
    listeners,
    timers,
    goTo: (pathname) => {
      location.pathname = pathname;
    },
  };
}

function mouseClick(target: Element): MouseEvent {
  const event = new MouseEvent('click', { button: 0, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('keepIsolatedPageInItsDocument', () => {
  it('loads the page again when a client-side link brought it into another page’s document', () => {
    const fake = fakeWindow('https://zappyo.test/category/racing');
    const leave = keepIsolatedPageInItsDocument(fake.page);

    expect(fake.reload).toHaveBeenCalledTimes(1);
    expect(fake.listeners).toEqual([]);
    leave();
    expect(fake.timers).toEqual([]);
  });

  it('turns a click on one of our links into a full page load', () => {
    const fake = fakeWindow(HERE);
    keepIsolatedPageInItsDocument(fake.page);
    expect(fake.reload).not.toHaveBeenCalled();
    expect(fake.listeners).toHaveLength(1);

    const event = mouseClick(linkTo('/category/racing'));
    for (const listener of fake.listeners) {
      listener(event);
    }
    expect(event.defaultPrevented).toBe(true);
    expect(fake.assign).toHaveBeenCalledWith('https://zappyo.test/category/racing');

    const elsewhere = mouseClick(linkTo('https://example.com/'));
    for (const listener of fake.listeners) {
      listener(elsewhere);
    }
    expect(elsewhere.defaultPrevented).toBe(false);
    expect(fake.assign).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the page goes, and loads the next page again if it came another way', () => {
    const fake = fakeWindow(HERE);
    const leave = keepIsolatedPageInItsDocument(fake.page);
    fake.goTo('/search');
    leave();

    expect(fake.listeners).toEqual([]);
    expect(fake.reload).not.toHaveBeenCalled();
    for (const timer of fake.timers) {
      timer();
    }
    expect(fake.reload).toHaveBeenCalledTimes(1);
  });

  it('loads nothing again when the page goes but the address stays (React redrawing it)', () => {
    const fake = fakeWindow(HERE);
    const leave = keepIsolatedPageInItsDocument(fake.page);
    leave();
    for (const timer of fake.timers) {
      timer();
    }
    expect(fake.reload).not.toHaveBeenCalled();
  });
});
