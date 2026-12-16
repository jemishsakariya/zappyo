// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  createMaintenanceSource,
  MAINTENANCE_MAX_AGE_MS,
  maintenanceAnswer,
  staysOpenDuringMaintenance,
  type MaintenanceState,
} from './maintenance';
import { DEFAULT_MAINTENANCE_MESSAGE, escapeHtml, maintenancePageHtml } from './maintenance-page';
import { MAINTENANCE_PAGE_COLORS } from './tokens/maintenance-colors';

const ON: MaintenanceState = {
  isEnabled: true,
  message: 'Back at noon.',
  retryAfterSeconds: 900,
  siteName: 'Zappyo',
};

describe('the maintenance switch in the proxy', () => {
  it('is read at most every 30 seconds', async () => {
    let time = 0;
    const load = vi.fn(() => Promise.resolve(ON));
    const source = createMaintenanceSource({ load, now: () => time });
    await expect(source.current()).resolves.toEqual(ON);
    time = MAINTENANCE_MAX_AGE_MS - 1;
    await source.current();
    expect(load).toHaveBeenCalledTimes(1);
    time = MAINTENANCE_MAX_AGE_MS;
    await source.current();
    expect(load).toHaveBeenCalledTimes(2);
    expect(MAINTENANCE_MAX_AGE_MS).toBeLessThanOrEqual(30_000);
  });

  it('leaves the site open while the API has never answered, and keeps the last answer after', async () => {
    let time = 0;
    const load = vi
      .fn<() => Promise<MaintenanceState>>()
      .mockRejectedValueOnce(new Error('API down'))
      .mockResolvedValueOnce(ON)
      .mockRejectedValueOnce(new Error('API down'));
    const source = createMaintenanceSource({ load, now: () => time });
    expect((await source.current()).isEnabled).toBe(false);
    time = MAINTENANCE_MAX_AGE_MS;
    expect((await source.current()).isEnabled).toBe(true);
    time = 2 * MAINTENANCE_MAX_AGE_MS;
    expect((await source.current()).isEnabled).toBe(true);
  });
});

describe('staysOpenDuringMaintenance', () => {
  it('keeps the internal routes and the page’s logo open, and nothing else', () => {
    expect(staysOpenDuringMaintenance('/internal/health')).toBe(true);
    expect(staysOpenDuringMaintenance('/internal/revalidate')).toBe(true);
    expect(staysOpenDuringMaintenance('/brand/zappyo-logo.webp')).toBe(true);
    for (const path of ['/', '/games/space-race', '/robots.txt', '/sitemap.xml', '/internals']) {
      expect(staysOpenDuringMaintenance(path)).toBe(false);
    }
  });
});

describe('maintenanceAnswer', () => {
  it('is a 503 with Retry-After, never cached, as an HTML page', () => {
    const answer = maintenanceAnswer(ON, 'abc123');
    expect(answer.status).toBe(503);
    expect(answer.headers).toEqual({
      'content-type': 'text/html; charset=utf-8',
      'retry-after': '900',
      'cache-control': 'no-store',
    });
    expect(answer.body).toContain('<p>Back at noon.</p>');
  });
});

describe('maintenancePageHtml', () => {
  it('shows the logo, the site name, the message and a style that carries the nonce', () => {
    const html = maintenancePageHtml({
      siteName: 'Zappyo',
      message: ' Back soon. ',
      nonce: 'n0nce',
    });
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<title>Down for maintenance | Zappyo</title>');
    expect(html).toContain('<img src="/brand/zappyo-logo.webp" alt="Zappyo"');
    expect(html).toContain('<style nonce="n0nce">');
    expect(html).toContain('<p>Back soon.</p>');
    expect(html).not.toMatch(/<script|<link|https?:\/\//);
  });

  it('uses the default message when the admin left it empty', () => {
    const html = maintenancePageHtml({ siteName: 'Zappyo', message: '  ', nonce: 'n' });
    expect(html).toContain(`<p>${DEFAULT_MAINTENANCE_MESSAGE}</p>`);
  });

  it('escapes the site name and the message', () => {
    const html = maintenancePageHtml({
      siteName: 'A "B" & <C>',
      message: '<script>alert(1)</script>',
      nonce: 'n',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('alt="A &quot;B&quot; &amp; &lt;C&gt;"');
    expect(escapeHtml(`'`)).toBe('&#39;');
  });

  it('uses the dark theme’s token values', () => {
    const tokens = readFileSync(
      path.join(import.meta.dirname, '../../../packages/ui/src/tokens/tokens.css'),
      'utf8',
    );
    const darkBlock = tokens.slice(tokens.indexOf(":root,\n[data-theme='dark']"));
    const darkTokens = darkBlock.slice(0, darkBlock.indexOf('}'));
    const valueOf = (name: string): string | undefined =>
      new RegExp(`--${name}: ([^;]+);`).exec(darkTokens)?.[1];
    expect(MAINTENANCE_PAGE_COLORS).toEqual({
      background: valueOf('bg'),
      surface: valueOf('surf'),
      line: valueOf('line'),
      ink: valueOf('ink'),
      mute: valueOf('mute'),
    });
  });
});
