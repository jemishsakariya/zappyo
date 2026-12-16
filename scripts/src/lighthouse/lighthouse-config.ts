/**
 * What the Lighthouse run measures (P3-PL-03, kyp/frontend/performance.md section 9): the homepage, a
 * category page and a game page before Play, on Lighthouse's phone profile (a mid-range phone on a slow
 * 4G network, simulated) and its desktop profile. Three runs of each; the middle one is reported.
 *
 * Until Phase 8 the scores are a report, not a gate. Layout shift is the one exception: the ad slots are
 * drawn empty (`WEB_SHOW_AD_PLACEHOLDERS=true`), and a shift above 0.1 fails the run. Pure data and pure
 * functions, so it is tested without a browser.
 */

export const LIGHTHOUSE_PROFILES = ['mobile', 'desktop'] as const;
export type LighthouseProfile = (typeof LIGHTHOUSE_PROFILES)[number];

/** The pages, on the demo catalogue (`pnpm db:seed:demo`). */
export const LIGHTHOUSE_PAGES = [
  { name: 'Homepage', path: '/' },
  { name: 'Category page', path: '/category/action' },
  { name: 'Game page (before Play)', path: '/games/neon-runner' },
] as const;

/** The Core Web Vitals targets (kyp/frontend/performance.md section 2), as Lighthouse audits. */
export const TARGETS = {
  largestContentfulPaintMs: 2_500,
  cumulativeLayoutShift: 0.1,
  totalBlockingTimeMs: 200,
} as const;

/** The configuration `lhci collect` and `lhci assert` read for one profile. */
export function lighthouseConfig(
  profile: LighthouseProfile,
  baseUrl: string,
  chromeFlags: readonly string[],
): Record<string, unknown> {
  const origin = baseUrl.replace(/\/+$/u, '');
  return {
    ci: {
      collect: {
        url: LIGHTHOUSE_PAGES.map((page) => `${origin}${page.path}`),
        numberOfRuns: 3,
        settings: {
          ...(profile === 'desktop' ? { preset: 'desktop' } : {}),
          chromeFlags: chromeFlags.join(' '),
          // Performance, accessibility, best practices and SEO; PWA is not a goal.
          onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        },
      },
      assert: {
        assertions: {
          'cumulative-layout-shift': [
            'error',
            { maxNumericValue: TARGETS.cumulativeLayoutShift, aggregationMethod: 'median' },
          ],
          'largest-contentful-paint': [
            'warn',
            { maxNumericValue: TARGETS.largestContentfulPaintMs, aggregationMethod: 'median' },
          ],
          'total-blocking-time': [
            'warn',
            { maxNumericValue: TARGETS.totalBlockingTimeMs, aggregationMethod: 'median' },
          ],
          'categories:performance': ['warn', { minScore: 0.9, aggregationMethod: 'median' }],
          'categories:accessibility': ['warn', { minScore: 0.95, aggregationMethod: 'median' }],
        },
      },
    },
  };
}

/** The numbers of one page in one profile, from its middle run. */
export interface PageResult {
  profile: LighthouseProfile;
  url: string;
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  largestContentfulPaintMs: number | null;
  cumulativeLayoutShift: number | null;
  totalBlockingTimeMs: number | null;
}

/** Reads a number out of a Lighthouse report, or `null` when it is not there. */
function numberAt(report: unknown, ...path: string[]): number | null {
  let value: unknown = report;
  for (const key of path) {
    value = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
  }
  return typeof value === 'number' ? value : null;
}

/** The numbers of a Lighthouse report (its JSON). Scores are 0 to 100. */
export function pageResultOf(profile: LighthouseProfile, url: string, report: unknown): PageResult {
  const score = (category: string): number | null => {
    const value = numberAt(report, 'categories', category, 'score');
    return value === null ? null : Math.round(value * 100);
  };
  const audit = (id: string): number | null => numberAt(report, 'audits', id, 'numericValue');
  return {
    profile,
    url,
    performance: score('performance'),
    accessibility: score('accessibility'),
    bestPractices: score('best-practices'),
    seo: score('seo'),
    largestContentfulPaintMs: audit('largest-contentful-paint'),
    cumulativeLayoutShift: audit('cumulative-layout-shift'),
    totalBlockingTimeMs: audit('total-blocking-time'),
  };
}

function nameOf(url: string): string {
  const path = new URL(url).pathname;
  return LIGHTHOUSE_PAGES.find((page) => page.path === path)?.name ?? path;
}

function shown(value: number | null, format: (value: number) => string): string {
  return value === null ? '–' : format(value);
}

/** The results as a Markdown table, for the pull request's job summary and kyp. */
export function summaryTable(results: readonly PageResult[]): string {
  const lines = [
    '| Page | Profile | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const result of results) {
    lines.push(
      `| ${nameOf(result.url)} | ${result.profile === 'mobile' ? 'Phone' : 'Desktop'} | ` +
        [
          shown(result.performance, String),
          shown(result.accessibility, String),
          shown(result.bestPractices, String),
          shown(result.seo, String),
          shown(result.largestContentfulPaintMs, (ms) => `${(ms / 1_000).toFixed(1)} s`),
          shown(result.cumulativeLayoutShift, (shift) => shift.toFixed(3)),
          shown(result.totalBlockingTimeMs, (ms) => `${String(Math.round(ms))} ms`),
        ].join(' | ') +
        ' |',
    );
  }
  return lines.join('\n');
}
