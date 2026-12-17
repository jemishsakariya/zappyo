import { describe, expect, it } from 'vitest';

import {
  COMPUTE_TRENDING,
  FINALISE_DAILY_STATISTICS,
  FLUSH_EVENT_BUFFER,
  PURGE_OLD_ANALYTICS_EVENTS,
  ROLLUP_DAILY_STATISTICS,
} from '../jobs/index.js';
import { analyticsBufferKeyOf, BufferedAnalyticsEventSchema } from './pipeline.schemas.js';

const EVENT = {
  id: '6f1c1a4e-2b3d-4c5e-8f90-1a2b3c4d5e6f',
  name: 'page_view',
  occurredAt: '2026-12-17T10:00:00.000Z',
  receivedAt: '2026-12-17T10:00:01.000Z',
  visitorHash: 'a'.repeat(64),
  gameId: null,
  categoryId: null,
  device: 'DESKTOP',
  country: 'DE',
  trafficSource: 'DIRECT',
  isSuspectedBot: false,
  properties: { path: '/', pageType: 'HOME', referrerHost: null },
};

describe('the analytics buffer', () => {
  it('lives at the key the API builds, per environment and test scope', () => {
    expect(analyticsBufferKeyOf('production')).toBe('zappyo:prod:analytics:buffer');
    expect(analyticsBufferKeyOf('test', 'tabc')).toBe('zappyo:test:tabc:analytics:buffer');
  });

  it('holds events with every dimension the API decided', () => {
    expect(BufferedAnalyticsEventSchema.safeParse(EVENT).success).toBe(true);
    expect(BufferedAnalyticsEventSchema.safeParse({ ...EVENT, visitorHash: null }).success).toBe(
      true,
    );
  });

  it('refuses an unknown name, a raw address in the visitor hash, OTHER and extra fields', () => {
    const parse = (change: Record<string, unknown>) =>
      BufferedAnalyticsEventSchema.safeParse({ ...EVENT, ...change }).success;
    expect(parse({ name: 'game_completed' })).toBe(false);
    expect(parse({ visitorHash: '203.0.113.7' })).toBe(false);
    expect(parse({ country: 'OTHER' })).toBe(false);
    expect(parse({ ip: '203.0.113.7' })).toBe(false);
  });
});

describe('analytics jobs', () => {
  it('all run on the analytics queue', () => {
    for (const spec of [
      FLUSH_EVENT_BUFFER,
      ROLLUP_DAILY_STATISTICS,
      FINALISE_DAILY_STATISTICS,
      COMPUTE_TRENDING,
      PURGE_OLD_ANALYTICS_EVENTS,
    ]) {
      expect(spec.queue).toBe('analytics');
    }
  });

  it('let a rollup name its day, or leave it to the job', () => {
    expect(ROLLUP_DAILY_STATISTICS.payload.safeParse({}).success).toBe(true);
    expect(ROLLUP_DAILY_STATISTICS.payload.safeParse({ date: '2026-12-16' }).success).toBe(true);
    expect(FINALISE_DAILY_STATISTICS.payload.safeParse({ date: '16/12/2026' }).success).toBe(false);
    expect(FLUSH_EVENT_BUFFER.payload.safeParse({ date: '2026-12-16' }).success).toBe(false);
  });
});
