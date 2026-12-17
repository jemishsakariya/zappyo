import { describe, expect, it } from 'vitest';

import {
  budgetReport,
  budgetTable,
  JAVASCRIPT_BUDGET_KIB,
  JAVASCRIPT_BUDGET_PAGES,
  scriptSourcesOf,
  type BudgetPage,
  type MeasuredPage,
} from './javascript-budget.js';

const KIB = 1_024;
const HOME: BudgetPage = { name: 'Homepage', path: '/', kind: 'page' };
const GAME: BudgetPage = { name: 'Game page', path: '/games/a', kind: 'game-page' };

function page(budgetPage: BudgetPage, scripts: Record<string, number>): MeasuredPage {
  return {
    page: budgetPage,
    scripts: Object.entries(scripts).map(([source, kib]) => ({ source, gzipBytes: kib * KIB })),
  };
}

describe('scriptSourcesOf', () => {
  it('lists every script address in order, decoded, without nomodule and inline scripts', () => {
    const html = [
      '<script src="/_next/static/chunks/a.js" async="" nonce="n"></script>',
      '<script nonce="n">self.__next_f.push([1,""])</script>',
      '<script src="/_next/static/chunks/polyfills.js" noModule="" nonce="n"></script>',
      '<script nonce="n" src="/_next/static/chunks/b.js?v=1&amp;x=2" async=""></script>',
    ].join('');
    expect(scriptSourcesOf(html)).toEqual([
      '/_next/static/chunks/a.js',
      '/_next/static/chunks/b.js?v=1&x=2',
    ]);
  });
});

describe('budgetReport', () => {
  it('counts what every page loads as shared and the rest as each page’s own extra', () => {
    const report = budgetReport([
      page(HOME, { 'framework.js': 150, 'home.js': 5 }),
      page(GAME, { 'framework.js': 150, 'player.js': 25 }),
    ]);
    expect(report.sharedKib).toBe(150);
    expect(report.pages.map((result) => [result.totalKib, result.extraKib])).toEqual([
      [155, 5],
      [175, 25],
    ]);
    expect(report.withinBudget).toBe(true);
  });

  it('counts a script a page lists twice once', () => {
    const doubled: MeasuredPage = {
      page: HOME,
      scripts: [
        { source: 'a.js', gzipBytes: 10 * KIB },
        { source: 'b.js', gzipBytes: KIB },
        { source: 'b.js', gzipBytes: KIB },
      ],
    };
    const [home] = budgetReport([doubled, page(GAME, { 'a.js': 10 })]).pages;
    expect([home?.totalKib, home?.extraKib]).toEqual([11, 1]);
  });

  it('fails when the shared part is over its budget', () => {
    const shared = JAVASCRIPT_BUDGET_KIB.shared + 1;
    const report = budgetReport([
      page(HOME, { 'big.js': shared }),
      page(GAME, { 'big.js': shared }),
    ]);
    expect(report.sharedWithinBudget).toBe(false);
    expect(report.withinBudget).toBe(false);
  });

  it('gives the game page 40 KiB of its own and every other page 30', () => {
    const report = budgetReport([
      page(HOME, { 'shared.js': 100, 'home.js': JAVASCRIPT_BUDGET_KIB.page + 1 }),
      page(GAME, { 'shared.js': 100, 'player.js': JAVASCRIPT_BUDGET_KIB.page + 1 }),
    ]);
    expect(report.pages.map((result) => [result.budgetKib, result.withinBudget])).toEqual([
      [JAVASCRIPT_BUDGET_KIB.page, false],
      [JAVASCRIPT_BUDGET_KIB.gamePage, true],
    ]);
    expect(report.withinBudget).toBe(false);
  });

  it('refuses an empty measurement', () => {
    expect(() => budgetReport([])).toThrow('No page was measured.');
  });
});

describe('the budget pages and table', () => {
  it('measures the key pages, with the game page on the game budget', () => {
    expect(JAVASCRIPT_BUDGET_PAGES.map((budgetPage) => budgetPage.path)).toEqual([
      '/',
      '/category/action',
      '/games/neon-runner',
      '/search?q=neon',
      '/blog',
      '/blog/five-games-for-a-coffee-break',
    ]);
    expect(
      JAVASCRIPT_BUDGET_PAGES.filter((budgetPage) => budgetPage.kind === 'game-page').map(
        (budgetPage) => budgetPage.path,
      ),
    ).toEqual(['/games/neon-runner']);
  });

  it('shows every page with its numbers and marks what is over', () => {
    const table = budgetTable(
      budgetReport([
        page(HOME, { 'shared.js': 100, 'home.js': 40 }),
        page(GAME, { 'shared.js': 100 }),
      ]),
    );
    expect(table).toContain(
      '| Homepage | 140.0 KiB | 100.0 KiB | 40.0 KiB | 30.0 KiB | **over** |',
    );
    expect(table).toContain('| Game page | 100.0 KiB | 100.0 KiB | 0.0 KiB | 40.0 KiB | within |');
    expect(table).toContain('Shared by every page: 100.0 KiB against 240.0 KiB (within).');
  });
});
