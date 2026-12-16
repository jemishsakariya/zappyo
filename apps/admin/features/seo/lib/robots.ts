import {
  ROBOTS_ALWAYS_DISALLOWED,
  RobotsPathSchema,
  type AdminSeoSettings,
  type SaveAdminSeoSettingsBody,
  type SitemapType,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The robots rules form (P4-AD-05, `/seo/robots`): the admin's own `Disallow` lines, stored as the `seo`
 * group's `robotsDisallowedPaths`. Rules apply to every search engine, after the fixed paths the website
 * always disallows (`ROBOTS_ALWAYS_DISALLOWED`), so a line is `Disallow: /path` and nothing else.
 */

const MAX_RULES = 50;
const DISALLOW_LINE = /^disallow:\s*(\S+)$/i;

/** The paths that keep search engines away from every page. */
const WHOLE_SITE_PATHS = new Set(['/', '/*']);

type Line = { number: number; text: string };

/** The lines that hold something, trimmed, with their line numbers. */
function linesOf(text: string): Line[] {
  return text
    .split('\n')
    .map((line, index) => ({ number: index + 1, text: line.trim() }))
    .filter((line) => line.text !== '');
}

function pathOf(line: string): string | null {
  return DISALLOW_LINE.exec(line)?.[1] ?? null;
}

/** One message per wrong line, naming it, so the admin finds it in a long list. */
export const RobotsRulesTextSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_RULES) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_RULES} rules.` });
      return;
    }
    const seen = new Set<string>();
    for (const line of lines) {
      const path = pathOf(line.text);
      if (path === null) {
        context.addIssue({
          code: 'custom',
          message: `Line ${line.number}: write each rule as Disallow: /path. Rules apply to every search engine.`,
        });
      } else if (!RobotsPathSchema.safeParse(path).success) {
        context.addIssue({
          code: 'custom',
          message: `Line ${line.number}: use a path that starts with /, such as /old-section/.`,
        });
      } else if (seen.has(path)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${line.number}: ${path} is there twice.`,
        });
      } else {
        seen.add(path);
      }
    }
  })
  .transform((text) => linesOf(text).flatMap((line) => pathOf(line.text) ?? []));

export const RobotsFormSchema = z.object({ rules: RobotsRulesTextSchema });

export type RobotsValues = z.input<typeof RobotsFormSchema>;
export type RobotsOutput = z.output<typeof RobotsFormSchema>;

/** The form's text for the saved paths: one `Disallow:` line each. */
export function robotsValuesOf(loaded: AdminSeoSettings): RobotsValues {
  return {
    rules: loaded.values.robotsDisallowedPaths.map((path) => `Disallow: ${path}`).join('\n'),
  };
}

/** The whole `seo` group as loaded, with the new paths, from the version the form loaded. */
export function robotsBodyOf(
  paths: readonly string[],
  loaded: AdminSeoSettings,
): SaveAdminSeoSettingsBody {
  return {
    values: { ...loaded.values, robotsDisallowedPaths: [...paths] },
    updatedAt: loaded.updatedAt,
  };
}

/** Whether these paths keep search engines away from every page. */
export function blocksWholeSite(paths: readonly string[]): boolean {
  return paths.some((path) => WHOLE_SITE_PATHS.has(path));
}

/**
 * The `Disallow` paths of a rules text as typed, for the preview: the lines that read as a rule, even while
 * others are still wrong.
 */
export function typedPaths(text: string): string[] {
  return linesOf(text).flatMap((line) => {
    const path = pathOf(line.text);
    return path !== null && RobotsPathSchema.safeParse(path).success ? [path] : [];
  });
}

/**
 * The `robots.txt` the website serves in production (kyp/frontend/seo.md section 5): every search engine,
 * the fixed paths, then the admin's own without repeats, and the sitemap index.
 */
export function robotsPreview(paths: readonly string[], origin: string): string {
  const disallow = [...new Set([...ROBOTS_ALWAYS_DISALLOWED, ...paths])];
  return [
    'User-agent: *',
    'Allow: /',
    ...disallow.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${origin}/sitemap.xml`,
  ].join('\n');
}

/** What each sitemap lists, for the status card. */
export const SITEMAP_TYPE_LABELS: Readonly<Record<SitemapType, string>> = {
  static: 'Fixed pages and blog categories',
  games: 'Games',
  categories: 'Categories',
  tags: 'Tags',
  collections: 'Collections',
  pages: 'Pages',
  blog: 'Blog posts',
};
