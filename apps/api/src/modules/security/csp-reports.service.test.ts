import { DISABLED_MONITOR, type ErrorMonitor, type NamedEventContext } from '@zappyo/monitoring';
import type { CspReportsBody } from '@zappyo/validation';
import type { FastifyBaseLogger } from 'fastify';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import {
  blockedHostOf,
  createCspReportsService,
  CSP_VIOLATION_EVENT,
  pagePathOf,
  violationsOf,
} from './csp-reports.service.js';

const WEB_ORIGIN = 'https://zappyo.test';
const SILENT_LOGGER: FastifyBaseLogger = pino({ level: 'silent' });

describe('blockedHostOf', () => {
  it.each([
    ['https://ads.example.com/tag.js?user=42', 'ads.example.com'],
    ['https://cdn.example.com:8443/a.js', 'cdn.example.com:8443'],
    ['inline', 'inline'],
    ['eval', 'eval'],
    ['data:image/png;base64,AAAA', 'data'],
    ['blob:https://zappyo.test/7f1c', 'blob'],
    ['', 'unknown'],
    [undefined, 'unknown'],
    ['not a url at all', 'unknown'],
  ])('turns %o into %o', (blocked, host) => {
    expect(blockedHostOf(blocked)).toBe(host);
  });
});

describe('pagePathOf', () => {
  it('keeps the path of one of our pages and drops its query and fragment', () => {
    expect(pagePathOf('https://zappyo.test/search?q=secret#top', WEB_ORIGIN)).toBe('/search');
  });

  it('drops a page of any other site', () => {
    expect(pagePathOf('https://evil.example/search', WEB_ORIGIN)).toBeNull();
    expect(pagePathOf('not a url', WEB_ORIGIN)).toBeNull();
    expect(pagePathOf(undefined, WEB_ORIGIN)).toBeNull();
  });
});

describe('violationsOf', () => {
  it('reads the report-uri shape, preferring the effective directive', () => {
    const body: CspReportsBody = {
      'csp-report': {
        'document-uri': 'https://zappyo.test/games/space?ref=mail',
        'violated-directive': "script-src-elem 'self' 'nonce-abc'",
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://tracker.example/t.js?id=1',
      },
    };

    expect(violationsOf(body, WEB_ORIGIN)).toEqual([
      { directive: 'script-src-elem', blockedHost: 'tracker.example', pagePath: '/games/space' },
    ]);
  });

  it('falls back to the first word of the violated directive for older browsers', () => {
    const body: CspReportsBody = {
      'csp-report': {
        'document-uri': 'https://zappyo.test/',
        'violated-directive': "img-src 'self'",
        'blocked-uri': 'data',
      },
    };

    expect(violationsOf(body, WEB_ORIGIN)).toEqual([
      { directive: 'img-src', blockedHost: 'data', pagePath: '/' },
    ]);
  });

  it('reads the Reporting API shape and skips other report types and other sites', () => {
    const body: CspReportsBody = [
      {
        type: 'csp-violation',
        url: 'https://zappyo.test/about?x=1',
        body: {
          documentURL: 'https://zappyo.test/about?x=1',
          effectiveDirective: 'connect-src',
          blockedURL: 'https://api.other.example/v1',
        },
      },
      { type: 'deprecation', url: 'https://zappyo.test/' },
      {
        type: 'csp-violation',
        url: 'https://evil.example/',
        body: { effectiveDirective: 'script-src', blockedURL: 'inline' },
      },
    ];

    expect(violationsOf(body, WEB_ORIGIN)).toEqual([
      { directive: 'connect-src', blockedHost: 'api.other.example', pagePath: '/about' },
    ]);
  });

  it('drops a report without a usable directive', () => {
    const body: CspReportsBody = {
      'csp-report': { 'document-uri': 'https://zappyo.test/', 'blocked-uri': 'inline' },
    };

    expect(violationsOf(body, WEB_ORIGIN)).toEqual([]);
  });
});

describe('createCspReportsService', () => {
  it('counts each kept violation as a csp-violation event grouped by directive and host', () => {
    const events: Array<{ name: string; context: NamedEventContext | undefined }> = [];
    const monitor: ErrorMonitor = {
      ...DISABLED_MONITOR,
      captureEvent(name, context) {
        events.push({ name, context });
      },
    };
    const service = createCspReportsService({ webOrigin: WEB_ORIGIN, monitor });

    const kept = service.record(
      {
        'csp-report': {
          'document-uri': 'https://zappyo.test/play',
          'effective-directive': 'frame-src',
          'blocked-uri': 'https://ads.example/frame',
        },
      },
      SILENT_LOGGER,
    );

    expect(kept).toBe(1);
    expect(events).toEqual([
      {
        name: CSP_VIOLATION_EVENT,
        context: {
          level: 'warning',
          groupBy: ['frame-src', 'ads.example'],
          tags: { directive: 'frame-src', blockedHost: 'ads.example', pagePath: '/play' },
        },
      },
    ]);
  });
});
