// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { startBrowserMonitoring } from './browser.js';
import { DISABLED_MONITOR } from './monitor.js';
import { createRecordingTransport } from './testing.js';

describe('startBrowserMonitoring', () => {
  it('gives the disabled monitor without a DSN, and starts nothing', () => {
    const monitor = startBrowserMonitoring({
      dsn: null,
      environment: 'test',
      release: null,
      service: 'web',
    });

    expect(monitor).toBe(DISABLED_MONITOR);
  });

  it('sends an error with the page address but without its query string', async () => {
    window.history.replaceState(null, '', '/search?q=player@example.com');
    const recording = createRecordingTransport();
    const monitor = startBrowserMonitoring({
      dsn: 'https://public@sentry.zappyo.test/2',
      environment: 'test',
      release: 'abc1234',
      service: 'web',
      transport: recording.transport,
    });

    monitor.captureError(new Error('render failed'), { tags: { boundary: 'page' } });
    await monitor.flush(2_000);

    expect(recording.events).toHaveLength(1);
    const [event] = recording.events;
    expect(event?.request?.url).toBe('http://localhost:3000/search');
    expect(event?.tags).toMatchObject({ service: 'web', boundary: 'page' });
    expect(event?.release).toBe('abc1234');
    expect(recording.rawEnvelopes.join('')).not.toContain('player@example.com');
    await monitor.close(2_000);
  });
});
