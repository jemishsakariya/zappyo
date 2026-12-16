/**
 * The bot-check widget (Cloudflare Turnstile, decision 0029), faked for the website tests and the
 * end-to-end scenarios (`@web-tests/bot-check-fake`). No test reaches Cloudflare: `fakeBotCheck` answers
 * Turnstile's script itself with `page.route`, and stops and records anything else bound for Cloudflare's
 * challenge host.
 *
 * The fake renders a small box and gives its token at once, as the always-pass test key does:
 * `XXXX.DUMMY.TOKEN.XXXX` (the one token the API accepts in `BOT_CHECK_MODE=test`) to pass, another
 * string to fail. `unreachable` makes the script fail to load.
 */
import type { Page } from '@playwright/test';

/** Turnstile's published dummy token: the API in test mode accepts exactly this. */
export const PASSING_BOT_CHECK_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** Any other token: the API in test mode refuses it with `403 BOT_CHECK_FAILED`. */
export const FAILING_BOT_CHECK_TOKEN = 'XXXX.REFUSED.TOKEN.XXXX';

/** How the faked widget behaves. */
export type BotCheckOutcome = 'pass' | 'fail' | 'unreachable';

/** Turnstile's script, as the website asks for it (`features/bot-check`). */
const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Cloudflare's challenge host: nothing else may be reached there. */
const CHALLENGE_HOST = /^https:\/\/challenges\.cloudflare\.com\//;

/** Turnstile's browser API, faked: every widget gives `token` as soon as it is rendered or reset. */
export function fakeTurnstileScript(token: string): string {
  return `(function () {
  var widgets = {};
  var count = 0;
  function solve(id) {
    setTimeout(function () {
      var widget = widgets[id];
      if (widget) { widget.options.callback(${JSON.stringify(token)}); }
    }, 0);
  }
  window.turnstile = {
    render: function (container, options) {
      count += 1;
      var id = 'fake-widget-' + count;
      var parent = typeof container === 'string' ? document.querySelector(container) : container;
      var box = document.createElement('div');
      box.setAttribute('data-fake-bot-check', id);
      box.textContent = 'Security check (test)';
      parent.appendChild(box);
      widgets[id] = { options: options, box: box };
      solve(id);
      return id;
    },
    reset: function (id) { solve(id); },
    remove: function (id) {
      var widget = widgets[id];
      if (widget) { widget.box.remove(); delete widgets[id]; }
    },
    getResponse: function () { return ${JSON.stringify(token)}; }
  };
})();`;
}

/**
 * Fakes the bot-check widget on `page` and returns the list of other requests bound for Cloudflare's
 * challenge host, which are stopped: a test expects it to stay empty.
 */
export async function fakeBotCheck(
  page: Pick<Page, 'route'>,
  outcome: BotCheckOutcome = 'pass',
): Promise<string[]> {
  const reached: string[] = [];
  await page.route(CHALLENGE_HOST, (route) => {
    reached.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  // Registered last, so it is matched first.
  await page.route(TURNSTILE_SCRIPT, (route) => {
    if (outcome === 'unreachable') {
      return route.abort('blockedbyclient');
    }
    const token = outcome === 'pass' ? PASSING_BOT_CHECK_TOKEN : FAILING_BOT_CHECK_TOKEN;
    return route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: fakeTurnstileScript(token),
    });
  });
  return reached;
}
