import type { IntegrationMethod, PermissionKey, PublishRequirementKey } from '@zappyo/validation';

import { can, type PermissionRule } from '@/lib/permissions';
import type { GameEditorTab } from '@/lib/routes';

/** One tab of the game editor (kyp/adminpanel/screens.md, `/games/[gameId]/…`). */
export type EditorTabSpec = {
  tab: GameEditorTab;
  label: string;
  /** Shown only to admins with this permission besides `games.view` (the Analytics tab, P7-AD-05). */
  permission?: PermissionKey;
};

/** Every tab, in the order of the tab bar. */
export const EDITOR_TABS: readonly EditorTabSpec[] = [
  { tab: 'basic', label: 'Basic' },
  { tab: 'media', label: 'Media' },
  { tab: 'configuration', label: 'Game configuration' },
  { tab: 'content', label: 'Content' },
  { tab: 'seo', label: 'SEO' },
  { tab: 'publication', label: 'Publication' },
  { tab: 'builds', label: 'Builds' },
  { tab: 'advertising', label: 'Advertising' },
  { tab: 'analytics', label: 'Analytics', permission: 'analytics.view' },
];

/**
 * The tabs built so far (kyp/adminpanel/ui-ux.md section 5: a tab shows from the step that builds it, never
 * empty). Each step that builds a tab adds it here.
 */
export const BUILT_TABS: ReadonlySet<GameEditorTab> = new Set<GameEditorTab>([
  'basic',
  'media',
  'configuration',
  'content',
  'seo',
  'publication',
  'builds',
  'advertising',
  'analytics',
]);

/**
 * Who may change each tab (decision 0025 point 3): every tab needs `games.edit`, except the SEO tab, which
 * an SEO Manager may change with `seo.manage` too, and the Advertising tab, which an Advertising Manager may
 * change with `ads.manage` (P5-AD-07). The Publication and Builds tabs check their own actions' permissions
 * on top.
 */
export function tabEditRule(tab: GameEditorTab | null): PermissionRule {
  if (tab === 'seo') {
    return { anyOf: ['games.edit', 'seo.manage'] };
  }
  if (tab === 'advertising') {
    return { anyOf: ['games.edit', 'ads.manage'] };
  }
  return 'games.edit';
}

/** The tabs the tab bar shows, in order: the built ones this admin may open. */
export function shownTabs(granted?: readonly PermissionKey[]): EditorTabSpec[] {
  return EDITOR_TABS.filter(
    (spec) =>
      BUILT_TABS.has(spec.tab) &&
      (spec.permission === undefined || granted === undefined || can(granted, spec.permission)),
  );
}

/** Where `/games/<id>` opens: the first tab shown. */
export function firstTab(): GameEditorTab {
  const [first] = shownTabs();
  if (first === undefined) {
    throw new Error('The game editor shows no tab.');
  }
  return first.tab;
}

/** The tab where each publish requirement is filled in (kyp/backend/game-pipeline.md, "Publish requirements"). */
export const REQUIREMENT_TABS: Readonly<Record<PublishRequirementKey, GameEditorTab>> = {
  title: 'basic',
  slug: 'basic',
  shortDescription: 'basic',
  longDescription: 'basic',
  primaryCategory: 'basic',
  licenseInfo: 'basic',
  licenseConfirmed: 'basic',
  icon: 'media',
  thumbnail: 'media',
  supportedDevices: 'configuration',
  orientation: 'configuration',
  activeBuild: 'builds',
};

/** The tab where a requirement is filled in: an external game meets `activeBuild` with its checked URL. */
export function requirementTab(
  key: PublishRequirementKey,
  method: IntegrationMethod,
): GameEditorTab {
  if (key === 'activeBuild' && method === 'EXTERNAL_URL') {
    return 'configuration';
  }
  return REQUIREMENT_TABS[key];
}

/** The tabs that hold something the game still misses before it can go live: they get a warning dot. */
export function tabsMissingData(
  missing: readonly PublishRequirementKey[],
  method: IntegrationMethod,
): Set<GameEditorTab> {
  return new Set(missing.map((key) => requirementTab(key, method)));
}

/**
 * The tab an editor address shows, or `null` for another address. A page inside a tab belongs to it:
 * `/games/<id>/builds` and `/games/<id>/builds/<buildId>` both show `builds`.
 */
export function tabOfPath(pathname: string): GameEditorTab | null {
  const segment = pathname.split('/')[3];
  return EDITOR_TABS.find((spec) => spec.tab === segment)?.tab ?? null;
}

/** Whether the address is a page inside a tab (`/games/<id>/builds/<buildId>`), not the tab itself. */
export function isPageInsideTab(pathname: string): boolean {
  return tabOfPath(pathname) !== null && pathname.split('/').filter(Boolean).length > 3;
}
