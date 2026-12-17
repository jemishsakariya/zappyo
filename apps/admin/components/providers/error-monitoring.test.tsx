import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { activeMonitor, DISABLED_MONITOR, type ErrorMonitor } from '@zappyo/monitoring';

import { ErrorMonitoring } from './error-monitoring';

const started: ErrorMonitor = { ...DISABLED_MONITOR, isEnabled: true };
const startBrowserMonitoring = vi.fn(() => started);

vi.mock('@zappyo/monitoring/browser', () => ({ startBrowserMonitoring }));

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('ErrorMonitoring', () => {
  it('loads nothing without a DSN', async () => {
    render(<ErrorMonitoring settings={{ dsn: null, environment: 'test', release: null }} />);
    await settle();

    expect(startBrowserMonitoring).not.toHaveBeenCalled();
    expect(activeMonitor()).toBe(DISABLED_MONITOR);
  });

  it('starts the browser tracker for the panel once, when a DSN is set', async () => {
    const settings = {
      dsn: 'https://public@o1.ingest.sentry.io/5',
      environment: 'test',
      release: null,
    };
    render(<ErrorMonitoring settings={settings} />);
    render(<ErrorMonitoring settings={settings} />);
    await settle();

    expect(startBrowserMonitoring).toHaveBeenCalledTimes(1);
    expect(startBrowserMonitoring).toHaveBeenCalledWith({ ...settings, service: 'admin' });
    expect(activeMonitor()).toBe(started);
  });
});
