import { describe, expect, it } from 'vitest';

import { activeMonitor, captureError, DISABLED_MONITOR, setActiveMonitor } from './monitor.js';
import { createNodeMonitor } from './node.js';
import { createRecordingTransport } from './testing.js';

const DSN = 'https://public@sentry.zappyo.test/1';

function settings(dsn: string | null = DSN) {
  return { dsn, environment: 'test', release: 'abc1234', service: 'api' };
}

describe('createNodeMonitor', () => {
  it('gives the disabled monitor without a DSN, so nothing is ever sent', () => {
    const monitor = createNodeMonitor(settings(null));

    expect(monitor).toBe(DISABLED_MONITOR);
    expect(monitor.isEnabled).toBe(false);
  });

  it('sends an error with the release, environment, service and its own tags, scrubbed', async () => {
    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({ ...settings(), transport: recording.transport });

    monitor.captureError(new Error('boom for player@example.com', { cause: new Error('inner') }), {
      tags: { requestId: 'req_1' },
      extra: { password: 'hunter2' },
    });
    await monitor.flush(2_000);

    expect(recording.events).toHaveLength(1);
    const [event] = recording.events;
    expect(event?.release).toBe('abc1234');
    expect(event?.environment).toBe('test');
    expect(event?.tags).toMatchObject({ service: 'api', requestId: 'req_1' });
    expect(event?.exception?.values?.map((value) => value.value)).toEqual([
      'inner',
      'boom for [email]',
    ]);
    expect(event?.server_name).toBeUndefined();
    expect(recording.rawEnvelopes.join('')).not.toContain('hunter2');
    expect(recording.rawEnvelopes.join('')).not.toContain('player@example.com');
    await monitor.close(2_000);
  });

  it('keeps the tags of one report out of the next', async () => {
    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({ ...settings(), transport: recording.transport });

    monitor.captureError(new Error('first'), { tags: { requestId: 'req_1' } });
    monitor.captureError(new Error('second'));
    await monitor.flush(2_000);

    expect(recording.events[1]?.tags).not.toHaveProperty('requestId');
    await monitor.close(2_000);
  });

  it('sends a named event grouped by its name and parts, at warning level by default', async () => {
    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({ ...settings(), transport: recording.transport });

    monitor.captureEvent('operations.disk-space-low', {
      groupBy: ['/data'],
      tags: { check: 'disk' },
    });
    monitor.captureEvent('operations.backup-stale', { level: 'error' });
    await monitor.flush(2_000);

    expect(recording.events.map((event) => event.message)).toEqual([
      'operations.disk-space-low',
      'operations.backup-stale',
    ]);
    expect(recording.events[0]?.fingerprint).toEqual(['operations.disk-space-low', '/data']);
    expect(recording.events[0]?.level).toBe('warning');
    expect(recording.events[0]?.tags).toMatchObject({ event: 'operations.disk-space-low' });
    expect(recording.events[1]?.level).toBe('error');
    await monitor.close(2_000);
  });
});

describe('the active monitor', () => {
  it('reports through the monitor set for the process, and does nothing before one is set', async () => {
    expect(activeMonitor()).toBe(DISABLED_MONITOR);
    captureError(new Error('before'));

    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({ ...settings(), transport: recording.transport });
    setActiveMonitor(monitor);
    captureError(new Error('after'), { tags: { apiPath: '/v1/settings' } });
    await monitor.flush(2_000);

    expect(recording.events.map((event) => event.exception?.values?.[0]?.value)).toEqual(['after']);
    setActiveMonitor(DISABLED_MONITOR);
    await monitor.close(2_000);
  });
});
