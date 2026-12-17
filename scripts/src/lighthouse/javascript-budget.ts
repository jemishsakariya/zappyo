/**
 * The website's JavaScript budget (P8-FE-02, kyp/frontend/performance.md section 5, decision FE-0033):
 * every `<script src>` a page's HTML loads, gzipped, the way the Phase 3 review measured it. Scripts marked
 * `nomodule` are left out: they are the old browsers' polyfills, which current browsers never download.
 * What every measured page loads is the shared part; the rest of a page is its own extra. Lazily loaded
 * code (dialogs, the drawer, the error tracker after consent) is not in the HTML, so it is not counted.
 *
 * Pure data and pure functions, so it is tested without a browser; `scripts/javascript-budget.ts` fetches
 * the pages and runs it.
 */

/** Which extra budget a page has. */
export type BudgetPageKind = 'page' | 'game-page';

export interface BudgetPage {
  name: string;
  path: string;
  kind: BudgetPageKind;
}

/**
 * The pages measured, on the demo catalogue (`pnpm db:seed:demo`): the key pages of P8-FE-01 and the blog
 * list.
 */
export const JAVASCRIPT_BUDGET_PAGES: readonly BudgetPage[] = [
  { name: 'Homepage', path: '/', kind: 'page' },
  { name: 'Category page', path: '/category/action', kind: 'page' },
  { name: 'Game page (before Play)', path: '/games/neon-runner', kind: 'game-page' },
  { name: 'Search', path: '/search?q=neon', kind: 'page' },
  { name: 'Blog', path: '/blog', kind: 'page' },
  { name: 'Blog post', path: '/blog/five-games-for-a-coffee-break', kind: 'page' },
];

/** The budgets in KiB of gzipped JavaScript (decision FE-0033). */
export const JAVASCRIPT_BUDGET_KIB = {
  /** What every page loads: the framework, Zod and our shell. */
  shared: 240,
  /** A page's own JavaScript on top of the shared part: the home, list, search and content pages. */
  page: 30,
  /** The game page before Play, with the player core (decision FE-0020). */
  gamePage: 40,
} as const;

const KIB = 1_024;

/**
 * The script addresses a page's HTML loads, in order, without the `nomodule` ones. `&amp;` in an address is
 * decoded, as a browser does.
 */
export function scriptSourcesOf(html: string): string[] {
  const sources: string[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)>/giu)) {
    const attributes = match[1] ?? '';
    const source = /\ssrc="([^"]+)"/iu.exec(attributes)?.[1];
    if (source === undefined || /\snomodule\b/iu.test(attributes)) {
      continue;
    }
    sources.push(source.replaceAll('&amp;', '&'));
  }
  return sources;
}

/** One measured page: its scripts with their gzipped sizes in bytes. */
export interface MeasuredPage {
  page: BudgetPage;
  scripts: readonly { source: string; gzipBytes: number }[];
}

export interface PageBudgetResult {
  page: BudgetPage;
  totalKib: number;
  extraKib: number;
  budgetKib: number;
  withinBudget: boolean;
}

export interface BudgetReport {
  sharedKib: number;
  sharedBudgetKib: number;
  sharedWithinBudget: boolean;
  pages: PageBudgetResult[];
  withinBudget: boolean;
}

function kibOf(bytes: number): number {
  return bytes / KIB;
}

/** Checks the measured pages against the budgets. Needs at least one page. */
export function budgetReport(measured: readonly MeasuredPage[]): BudgetReport {
  const [first, ...rest] = measured;
  if (first === undefined) {
    throw new Error('No page was measured.');
  }
  const sizeOf = new Map<string, number>();
  for (const { scripts } of measured) {
    for (const script of scripts) {
      sizeOf.set(script.source, script.gzipBytes);
    }
  }
  const shared = new Set(first.scripts.map((script) => script.source));
  for (const { scripts } of rest) {
    const sources = new Set(scripts.map((script) => script.source));
    for (const source of shared) {
      if (!sources.has(source)) {
        shared.delete(source);
      }
    }
  }
  let sharedBytes = 0;
  for (const source of shared) {
    sharedBytes += sizeOf.get(source) ?? 0;
  }
  const pages = measured.map(({ page, scripts }) => {
    const unique = new Map(scripts.map((script) => [script.source, script.gzipBytes]));
    let totalBytes = 0;
    let extraBytes = 0;
    for (const [source, bytes] of unique) {
      totalBytes += bytes;
      if (!shared.has(source)) {
        extraBytes += bytes;
      }
    }
    const budgetKib =
      page.kind === 'game-page' ? JAVASCRIPT_BUDGET_KIB.gamePage : JAVASCRIPT_BUDGET_KIB.page;
    return {
      page,
      totalKib: kibOf(totalBytes),
      extraKib: kibOf(extraBytes),
      budgetKib,
      withinBudget: kibOf(extraBytes) <= budgetKib,
    };
  });
  const sharedKib = kibOf(sharedBytes);
  const sharedWithinBudget = sharedKib <= JAVASCRIPT_BUDGET_KIB.shared;
  return {
    sharedKib,
    sharedBudgetKib: JAVASCRIPT_BUDGET_KIB.shared,
    sharedWithinBudget,
    pages,
    withinBudget: sharedWithinBudget && pages.every((page) => page.withinBudget),
  };
}

function shownKib(kib: number): string {
  return `${kib.toFixed(1)} KiB`;
}

function verdict(withinBudget: boolean): string {
  return withinBudget ? 'within' : '**over**';
}

/** The report as a Markdown table, for the job summary and kyp. */
export function budgetTable(report: BudgetReport): string {
  const lines = [
    '| Page | Total | Shared | Own extra | Budget for the extra | Result |',
    '|---|---|---|---|---|---|',
  ];
  for (const result of report.pages) {
    lines.push(
      `| ${result.page.name} | ${shownKib(result.totalKib)} | ${shownKib(report.sharedKib)} | ` +
        `${shownKib(result.extraKib)} | ${shownKib(result.budgetKib)} | ${verdict(result.withinBudget)} |`,
    );
  }
  lines.push(
    '',
    `Shared by every page: ${shownKib(report.sharedKib)} against ${shownKib(report.sharedBudgetKib)} ` +
      `(${verdict(report.sharedWithinBudget)}).`,
  );
  return lines.join('\n');
}
