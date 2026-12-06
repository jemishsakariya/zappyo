import { renderHook } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { UNSAVED_CHANGES_MESSAGE, useUnsavedGuard } from './use-unsaved-guard';

const followed = vi.fn<(href: string) => void>();

/** Stands in for the router: a link click that reaches the document unstopped is "followed". */
function followLinks(event: MouseEvent): void {
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (link !== null) {
    event.preventDefault();
    followed(link.getAttribute('href') ?? '');
  }
}

function link(text: string, href: string, target?: string): HTMLAnchorElement {
  const element = document.createElement('a');
  element.textContent = text;
  element.href = href;
  if (target !== undefined) {
    element.target = target;
  }
  document.body.append(element);
  return element;
}

function guarded(isDirty: boolean) {
  return renderHook(({ dirty }) => useUnsavedGuard(dirty), { initialProps: { dirty: isDirty } });
}

let confirm: MockInstance<typeof window.confirm>;

beforeEach(() => {
  followed.mockReset();
  confirm = vi.spyOn(window, 'confirm');
  document.addEventListener('click', followLinks);
});

afterEach(() => {
  confirm.mockRestore();
  document.removeEventListener('click', followLinks);
  document.body.replaceChildren();
});

describe('useUnsavedGuard', () => {
  it('asks only when there are unsaved changes', async () => {
    const user = userEvent.setup();
    const games = link('Games', '/games');
    const { rerender } = guarded(false);
    await user.click(games);
    expect(confirm).not.toHaveBeenCalled();
    expect(followed).toHaveBeenCalledWith('/games');

    rerender({ dirty: true });
    confirm.mockReturnValue(false);
    followed.mockReset();
    await user.click(games);
    expect(confirm).toHaveBeenCalledWith(UNSAVED_CHANGES_MESSAGE);
    expect(followed).not.toHaveBeenCalled();
  });

  it('follows the link when the admin agrees to lose the changes', async () => {
    const user = userEvent.setup();
    const games = link('Games', '/games');
    guarded(true);
    confirm.mockReturnValue(true);
    await user.click(games);
    expect(followed).toHaveBeenCalledWith('/games');
  });

  it('leaves links to other sites and new tabs to the browser', async () => {
    const user = userEvent.setup();
    const help = link('Help', 'https://example.com/help');
    const newTab = link('Games in a new tab', '/games', '_blank');
    guarded(true);
    await user.click(help);
    await user.click(newTab);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('makes the browser ask before the tab closes, until released', () => {
    const { result, rerender } = guarded(true);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    result.current.release();
    const afterRelease = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterRelease);
    expect(afterRelease.defaultPrevented).toBe(false);

    rerender({ dirty: false });
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
  });

  it('confirmLeave asks when dirty and answers what the admin chose', () => {
    const { result } = guarded(true);
    confirm.mockReturnValue(false);
    expect(result.current.confirmLeave()).toBe(false);
    confirm.mockReturnValue(true);
    expect(result.current.confirmLeave()).toBe(true);
  });

  it('asks its own question when one is given', async () => {
    const user = userEvent.setup();
    const games = link('Games', '/games');
    const question = 'An upload is in progress. Leave this page and stop it?';
    const { result, rerender } = renderHook(({ asked }) => useUnsavedGuard(true, asked), {
      initialProps: { asked: question },
    });
    confirm.mockReturnValue(false);
    await user.click(games);
    expect(confirm).toHaveBeenLastCalledWith(question);
    result.current.confirmLeave();
    expect(confirm).toHaveBeenLastCalledWith(question);
    rerender({ asked: 'Stop the upload?' });
    result.current.confirmLeave();
    expect(confirm).toHaveBeenLastCalledWith('Stop the upload?');
  });
});
