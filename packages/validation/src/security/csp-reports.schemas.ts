/**
 * Content Security Policy violation reports (P8-FE-07, decision 0031 section 3): the body of
 * `POST /v1/security/csp-reports`, which the website's policy names in `report-uri` and `report-to`.
 *
 * Browsers send one of two shapes. Only the fields the API reads are listed; anything else a browser adds
 * is dropped by the schema. The API keeps even less (`CspViolationSchema`): the directive, the blocked host
 * and the page path, never a query string, a full URL or the visitor's address.
 */
import { z } from 'zod';

/** The route, so the website's policy and the API cannot name different addresses. */
export const CSP_REPORTS_PATH = '/v1/security/csp-reports';

/** The two content types browsers send reports with. */
export const CSP_REPORT_CONTENT_TYPES = [
  'application/csp-report',
  'application/reports+json',
] as const;

/** The endpoint's name in the `Reporting-Endpoints` header and the policy's `report-to`. */
export const CSP_REPORTING_GROUP = 'csp';

/** The largest body a browser sends for a few reports; anything bigger is refused before it is read. */
export const CSP_REPORT_BODY_LIMIT_BYTES = 16 * 1024;

/** At most this many reports in one Reporting API delivery. */
export const CSP_REPORTS_MAX_PER_DELIVERY = 20;

const url = z.string().max(4096);
const directive = z.string().max(200);

/** `report-uri` (`application/csp-report`): one report, its fields in kebab case. */
export const CspReportUriBodySchema = z.object({
  'csp-report': z.object({
    'document-uri': url.optional(),
    'violated-directive': directive.optional(),
    'effective-directive': directive.optional(),
    'blocked-uri': url.optional(),
  }),
});

/** One report of the Reporting API (`application/reports+json`); other report types are ignored. */
export const ReportingApiReportSchema = z.object({
  type: z.string().max(64),
  url: url.optional(),
  body: z
    .object({
      documentURL: url.optional(),
      effectiveDirective: directive.optional(),
      blockedURL: url.optional(),
    })
    .optional(),
});

/** The body: one `report-uri` report, or a list of Reporting API reports. */
export const CspReportsBodySchema = z.union([
  CspReportUriBodySchema,
  z.array(ReportingApiReportSchema).max(CSP_REPORTS_MAX_PER_DELIVERY),
]);

/**
 * What the API keeps of one violation: the directive (`script-src-elem`), the blocked host
 * (`ads.example.com`, or a keyword such as `inline` or `eval`) and the page's path without its query.
 */
export const CspViolationSchema = z.object({
  directive: z.string().regex(/^[a-z-]{1,40}$/),
  blockedHost: z.string().max(253),
  pagePath: z.string().startsWith('/').max(300),
});

export type CspReportUriBody = z.infer<typeof CspReportUriBodySchema>;
export type ReportingApiReport = z.infer<typeof ReportingApiReportSchema>;
export type CspReportsBody = z.infer<typeof CspReportsBodySchema>;
export type CspViolation = z.infer<typeof CspViolationSchema>;
