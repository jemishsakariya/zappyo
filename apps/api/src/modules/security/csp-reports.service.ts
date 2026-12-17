/**
 * CSP violation reports (P8-FE-07, decision 0031 section 3): what the API keeps of each report, and where
 * it goes. Of a report only three things are kept: the directive, the blocked host and the page's path.
 * No query string, no full URL, no visitor address, no script sample. Each violation is logged and counted
 * in the error tracker as a `csp-violation` event, one issue per directive and blocked host.
 */
import {
  CspViolationSchema,
  type CspReportsBody,
  type CspViolation,
  type ReportingApiReport,
} from '@zappyo/validation';
import type { ErrorMonitor } from '@zappyo/monitoring';
import type { FastifyBaseLogger } from 'fastify';

/** The event name Sentry's alert rules and searches match. */
export const CSP_VIOLATION_EVENT = 'csp-violation';

/** What a browser reports instead of a URL: `inline`, `eval`, `wasm-eval`, `trusted-types-sink`, … */
const KEYWORD_PATTERN = /^[a-z][a-z-]{0,39}$/;
const PAGE_PATH_MAX_LENGTH = 300;

/** `script-src-elem` from `script-src-elem` or, in older browsers, the directive with its sources. */
function directiveOf(value: string | undefined): string | null {
  const name = value?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  return name !== undefined && KEYWORD_PATTERN.test(name) ? name : null;
}

/**
 * The host a resource was blocked from (`ads.example.com`, with its port when it has one), the scheme for
 * `data:` and `blob:` resources, or the browser's keyword (`inline`, `eval`). `unknown` otherwise.
 */
export function blockedHostOf(blocked: string | undefined): string {
  const value = blocked?.trim() ?? '';
  if (KEYWORD_PATTERN.test(value)) {
    return value;
  }
  try {
    const url = new URL(value);
    if (url.host !== '') {
      return url.host;
    }
    return url.protocol.replace(/:$/, '');
  } catch {
    return 'unknown';
  }
}

/** The path of a page of our website, without its query; `null` for any other site's page. */
export function pagePathOf(documentUrl: string | undefined, webOrigin: string): string | null {
  if (documentUrl === undefined) {
    return null;
  }
  try {
    const url = new URL(documentUrl);
    return url.origin === webOrigin ? url.pathname.slice(0, PAGE_PATH_MAX_LENGTH) : null;
  } catch {
    return null;
  }
}

function violationOf(
  fields: {
    directive: string | undefined;
    blocked: string | undefined;
    documentUrl: string | undefined;
  },
  webOrigin: string,
): CspViolation | null {
  const directive = directiveOf(fields.directive);
  const pagePath = pagePathOf(fields.documentUrl, webOrigin);
  if (directive === null || pagePath === null) {
    return null;
  }
  const parsed = CspViolationSchema.safeParse({
    directive,
    blockedHost: blockedHostOf(fields.blocked),
    pagePath,
  });
  return parsed.success ? parsed.data : null;
}

function fromReportingApi(report: ReportingApiReport, webOrigin: string): CspViolation | null {
  if (report.type !== 'csp-violation' || report.body === undefined) {
    return null;
  }
  return violationOf(
    {
      directive: report.body.effectiveDirective,
      blocked: report.body.blockedURL,
      documentUrl: report.body.documentURL ?? report.url,
    },
    webOrigin,
  );
}

/**
 * The violations in one delivery that come from our website's pages. A report about another site's page,
 * or without a directive, is dropped: anyone can post to this route.
 */
export function violationsOf(body: CspReportsBody, webOrigin: string): CspViolation[] {
  if (Array.isArray(body)) {
    return body.flatMap((report) => fromReportingApi(report, webOrigin) ?? []);
  }
  const report = body['csp-report'];
  const violation = violationOf(
    {
      directive: report['effective-directive'] ?? report['violated-directive'],
      blocked: report['blocked-uri'],
      documentUrl: report['document-uri'],
    },
    webOrigin,
  );
  return violation === null ? [] : [violation];
}

export interface CspReportsService {
  /** Keeps what may be kept of each report, logs it and counts it. Returns how many were kept. */
  record(body: CspReportsBody, logger: FastifyBaseLogger): number;
}

export function createCspReportsService({
  webOrigin,
  monitor,
}: {
  webOrigin: string;
  monitor: ErrorMonitor;
}): CspReportsService {
  return {
    record(body, logger) {
      const violations = violationsOf(body, webOrigin);
      for (const violation of violations) {
        logger.info(violation, 'content security policy violation');
        monitor.captureEvent(CSP_VIOLATION_EVENT, {
          level: 'warning',
          groupBy: [violation.directive, violation.blockedHost],
          tags: { ...violation },
        });
      }
      return violations.length;
    },
  };
}
