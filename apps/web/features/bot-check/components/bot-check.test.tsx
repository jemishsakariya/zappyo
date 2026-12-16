import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { useBotCheck } from '../hooks/use-bot-check';
import {
  failLoading,
  fakeTurnstile,
  finishLoading,
  forgetTurnstile,
  turnstileScriptElement,
} from '../lib/fake-turnstile.test-helpers';
import { BotCheck, FAILED_MESSAGE } from './bot-check';

const SITE_KEY = '1x00000000000000000000AA';
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** A form as the pages will build it: the widget, the token, and "the API refused" to reset. */
function Form({ contactEmail }: { contactEmail?: string }): JSX.Element {
  const check = useBotCheck(SITE_KEY);
  return (
    <form>
      <BotCheck check={check} {...(contactEmail === undefined ? {} : { contactEmail })} />
      <span data-testid="token">{check.token ?? 'none'}</span>
      <button type="button" onClick={check.reset}>
        The API refused
      </button>
    </form>
  );
}

function token(): string | null {
  return screen.getByTestId('token').textContent;
}

afterEach(() => {
  forgetTurnstile();
  delete document.documentElement.dataset.theme;
});

describe('BotCheck', () => {
  it('loads the script on demand, renders explicitly with the site key and keeps the token', async () => {
    document.documentElement.dataset.theme = 'dark';
    const turnstile = fakeTurnstile();
    render(<Form />);
    expect(screen.getByRole('status').textContent).toBe('Loading the security check…');
    expect(turnstileScriptElement()).not.toBeNull();

    await act(async () => {
      finishLoading(turnstile.api);
      await Promise.resolve();
    });
    expect(turnstile.rendered).toHaveLength(1);
    const options = turnstile.latest();
    expect(options.sitekey).toBe(SITE_KEY);
    expect(options.theme).toBe('dark');
    expect(options['response-field']).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    expect(token()).toBe('none');

    act(() => {
      options.callback(DUMMY_TOKEN);
    });
    expect(token()).toBe(DUMMY_TOKEN);
  });

  it('clears the token and resets the widget after a refused submit', async () => {
    const user = userEvent.setup();
    const turnstile = fakeTurnstile();
    Reflect.set(window, 'turnstile', turnstile.api);
    render(<Form />);
    await act(() => Promise.resolve());
    act(() => {
      turnstile.latest().callback(DUMMY_TOKEN);
    });

    await user.click(screen.getByRole('button', { name: 'The API refused' }));
    expect(token()).toBe('none');
    expect(turnstile.api.reset).toHaveBeenCalledWith('widget-1');
  });

  it('forgets a token that expired', async () => {
    const turnstile = fakeTurnstile();
    Reflect.set(window, 'turnstile', turnstile.api);
    render(<Form />);
    await act(() => Promise.resolve());
    act(() => {
      turnstile.latest().callback(DUMMY_TOKEN);
    });
    act(() => {
      turnstile.latest()['expired-callback']();
    });
    expect(token()).toBe('none');
  });

  it('says clearly when the script cannot load, names the email, and tries again', async () => {
    const user = userEvent.setup();
    render(<Form contactEmail="hello@zappyo.games" />);
    await act(async () => {
      failLoading();
      await Promise.resolve();
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('The security check could not load.');
    expect(alert.textContent).toContain('hello@zappyo.games');
    expect(token()).toBe('none');

    const turnstile = fakeTurnstile();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status').textContent).toBe('Loading the security check…');
    await act(async () => {
      finishLoading(turnstile.api);
      await Promise.resolve();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(turnstile.rendered).toHaveLength(1);
  });

  it('shows a failed check with Try again, which resets the widget', async () => {
    const user = userEvent.setup();
    const turnstile = fakeTurnstile();
    Reflect.set(window, 'turnstile', turnstile.api);
    render(<Form />);
    await act(() => Promise.resolve());

    let handled = false;
    act(() => {
      handled = turnstile.latest()['error-callback']('300010');
    });
    expect(handled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain(FAILED_MESSAGE);

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(turnstile.api.reset).toHaveBeenCalledWith('widget-1');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('removes the widget when the form goes away', async () => {
    const turnstile = fakeTurnstile();
    Reflect.set(window, 'turnstile', turnstile.api);
    const { unmount } = render(<Form />);
    await act(() => Promise.resolve());
    unmount();
    expect(turnstile.api.remove).toHaveBeenCalledWith('widget-1');
  });
});
