import { describe, expect, it } from 'vitest';

import { lighthouseConfig, pageResultOf, summaryTable } from './lighthouse-config.js';

const REPORT = {
  categories: {
    performance: { score: 0.974 },
    accessibility: { score: 1 },
    'best-practices': { score: 0.96 },
    seo: { score: 0.63 },
  },
  audits: {
    'largest-contentful-paint': { numericValue: 1_234 },
    'cumulative-layout-shift': { numericValue: 0.0012 },
    'total-blocking-time': { numericValue: 188.6 },
  },
};

describe('the Lighthouse configuration', () => {
  it('measures the five key pages on the base address, three times each', () => {
    const config = lighthouseConfig('mobile', 'http://localhost:3000/', ['--headless=new']);
    expect(config).toMatchObject({
      ci: {
        collect: {
          url: [
            'http://localhost:3000/',
            'http://localhost:3000/category/action',
            'http://localhost:3000/games/neon-runner',
            'http://localhost:3000/search?q=neon',
            'http://localhost:3000/blog/five-games-for-a-coffee-break',
          ],
          numberOfRuns: 3,
          settings: { chromeFlags: '--headless=new' },
        },
      },
    });
  });

  it('uses the desktop preset only for the desktop profile', () => {
    const desktop = JSON.stringify(lighthouseConfig('desktop', 'http://x.test', []));
    const mobile = JSON.stringify(lighthouseConfig('mobile', 'http://x.test', []));
    expect(desktop).toContain('"preset":"desktop"');
    expect(mobile).not.toContain('preset');
  });

  it('fails on LCP, layout shift and accessibility; blocking time and performance warn (P8-FE-02)', () => {
    const config = lighthouseConfig('mobile', 'http://x.test', []);
    expect(config).toMatchObject({
      ci: {
        assert: {
          assertions: {
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['error', { maxNumericValue: 2_500 }],
            'categories:accessibility': ['error', { minScore: 0.95 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
            'categories:performance': ['warn', { minScore: 0.9 }],
          },
        },
      },
    });
    expect(JSON.stringify(config).match(/"error"/gu)).toHaveLength(3);
  });
});

describe('the Lighthouse summary', () => {
  it('reads the scores and the three numbers out of a report', () => {
    expect(pageResultOf('desktop', 'http://x.test/', REPORT)).toEqual({
      profile: 'desktop',
      url: 'http://x.test/',
      performance: 97,
      accessibility: 100,
      bestPractices: 96,
      seo: 63,
      largestContentfulPaintMs: 1_234,
      cumulativeLayoutShift: 0.0012,
      totalBlockingTimeMs: 188.6,
    });
  });

  it('shows a dash for a number the report lacks', () => {
    const result = pageResultOf('mobile', 'http://x.test/category/action', {});
    expect(result.performance).toBeNull();
    expect(summaryTable([result])).toContain(
      '| Category page | Phone | – | – | – | – | – | – | – |',
    );
  });

  it('writes one row per page and profile, with units', () => {
    const table = summaryTable([pageResultOf('mobile', 'http://x.test/games/neon-runner', REPORT)]);
    expect(table.split('\n')).toHaveLength(3);
    expect(table).toContain(
      '| Game page (before Play) | Phone | 97 | 100 | 96 | 63 | 1.2 s | 0.001 | 189 ms |',
    );
  });
});
