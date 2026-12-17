/**
 * P8-FE-07 (collecting the reports) against the real app and Redis: `POST /v1/security/csp-reports` takes
 * both report shapes a browser sends, keeps only the directive, blocked host and page path, logs them and
 * counts them in the error tracker, has its own rate limit and a small body limit, and needs no origin
 * header (browsers send reports by themselves).
 */
import type { ErrorMonitor, NamedEventContext } from '@zappyo/monitoring';
import { DISABLED_MONITOR } from '@zappyo/monitoring';
import { CSP_REPORT_BODY_LIMIT_BYTES, CSP_REPORTS_PATH } from '@zappyo/validation';
import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_RATE_LIMITS, type RateLimitRules } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, TEST_WEB_ORIGIN, type TestApp } from '#test/helpers/build-test-app.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { CSP_VIOLATION_EVENT } from './index.js';

const database = useTestDatabase();
const redis = useTestRedis();

const VISITOR_ADDRESS = '198.51.100.23';
/** The rate limit test's own address, so the other tests' reports do not count against it. */
const RATE_LIMITED_ADDRESS = '198.51.100.24';

const REPORT_URI_BODY = {
  'csp-report': {
    'document-uri': `${TEST_WEB_ORIGIN}/games/space-run?utm_source=mail&token=abc`,
    referrer: 'https://search.example/?q=zappyo',
    'violated-directive': 'script-src-elem',
    'effective-directive': 'script-src-elem',
    'original-policy': "default-src 'self'; report-uri /api/v1/security/csp-reports",
    'blocked-uri': 'https://tracker.example/pixel.js?visitor=42',
    'script-sample': 'alert(document.cookie)',
    'status-code': 200,
  },
};

const REPORTING_API_BODY = [
  {
    type: 'csp-violation',
    age: 10,
    url: `${TEST_WEB_ORIGIN}/about?ref=footer`,
    user_agent: 'Mozilla/5.0',
    body: {
      documentURL: `${TEST_WEB_ORIGIN}/about?ref=footer`,
      effectiveDirective: 'connect-src',
      blockedURL: 'https://api.other.example/collect?id=7',
      disposition: 'report',
      sample: '',
    },
  },
];

interface RecordedEvent {
  name: string;
  context: NamedEventContext | undefined;
}

let testApp: TestApp | undefined;

afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function start(
  rateLimits?: RateLimitRules,
): Promise<{ app: TestApp; events: RecordedEvent[] }> {
  const events: RecordedEvent[] = [];
  const monitor: ErrorMonitor = {
    ...DISABLED_MONITOR,
    captureEvent(name, context) {
      events.push({ name, context });
    },
  };
  testApp = await buildTestApp({
    database: database.client,
    redis,
    monitor,
    ...(rateLimits === undefined ? {} : { rateLimits }),
  });
  return { app: testApp, events };
}

function postReport(
  app: TestApp['app'],
  contentType: string,
  body: unknown,
  remoteAddress = VISITOR_ADDRESS,
) {
  return app.inject({
    method: 'POST',
    url: CSP_REPORTS_PATH,
    headers: { 'content-type': contentType },
    payload: JSON.stringify(body),
    remoteAddress,
  });
}

describe('POST /v1/security/csp-reports', () => {
  it('takes a report-uri report without an origin header and keeps only three fields', async () => {
    const { app, events } = await start();

    const response = await postReport(app.app, 'application/csp-report', REPORT_URI_BODY);

    expect(response.statusCode).toBe(204);
    expect(response.headers['cache-control']).toBe('no-store');
    const kept = {
      directive: 'script-src-elem',
      blockedHost: 'tracker.example',
      pagePath: '/games/space-run',
    };
    expect(events).toEqual([
      {
        name: CSP_VIOLATION_EVENT,
        context: { level: 'warning', groupBy: ['script-src-elem', 'tracker.example'], tags: kept },
      },
    ]);
    const logged = app.logLines.filter((line) => line.msg === 'content security policy violation');
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject(kept);
    const everythingKept = JSON.stringify([logged, events]);
    for (const dropped of [
      'utm_source',
      'token=abc',
      'visitor=42',
      'document.cookie',
      'search.example',
      VISITOR_ADDRESS,
    ]) {
      expect(everythingKept).not.toContain(dropped);
    }
  });

  it('takes a Reporting API delivery', async () => {
    const { app, events } = await start();

    const response = await postReport(app.app, 'application/reports+json', REPORTING_API_BODY);

    expect(response.statusCode).toBe(204);
    expect(events.map((event) => event.context?.tags)).toEqual([
      { directive: 'connect-src', blockedHost: 'api.other.example', pagePath: '/about' },
    ]);
  });

  it('answers 204 and records nothing for a report about another site', async () => {
    const { app, events } = await start();
    const foreign = {
      'csp-report': { ...REPORT_URI_BODY['csp-report'], 'document-uri': 'https://evil.example/' },
    };

    const response = await postReport(app.app, 'application/csp-report', foreign);

    expect(response.statusCode).toBe(204);
    expect(events).toEqual([]);
  });

  it('refuses a body that is not a report', async () => {
    const { app } = await start();

    const response = await postReport(app.app, 'application/csp-report', { hello: 'world' });

    expect(response.statusCode).toBe(400);
  });

  it('refuses a body over the limit', async () => {
    const { app } = await start();
    const huge = {
      'csp-report': {
        ...REPORT_URI_BODY['csp-report'],
        'script-sample': 'x'.repeat(CSP_REPORT_BODY_LIMIT_BYTES),
      },
    };

    const response = await postReport(app.app, 'application/csp-report', huge);

    expect(response.statusCode).toBe(413);
  });

  it('accepts the report content types on this route only', async () => {
    const { app } = await start();

    const response = await app.app.inject({
      method: 'POST',
      url: '/v1/contact',
      headers: { 'content-type': 'application/csp-report', origin: TEST_WEB_ORIGIN },
      payload: JSON.stringify(REPORT_URI_BODY),
    });

    expect(response.statusCode).toBe(415);
  });

  it('has its own rate limit', async () => {
    const { app } = await start({
      ...DEFAULT_RATE_LIMITS,
      'csp-report': { limit: 2, windowSeconds: 60, failClosed: false },
    });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await postReport(
        app.app,
        'application/csp-report',
        REPORT_URI_BODY,
        RATE_LIMITED_ADDRESS,
      );
      statuses.push(response.statusCode);
    }

    expect(statuses).toEqual([204, 204, 429]);
  });
});
