import { PUBLISH_REQUIREMENT_KEYS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  EDITOR_TABS,
  REQUIREMENT_TABS,
  firstTab,
  requirementTab,
  shownTabs,
  isPageInsideTab,
  tabEditRule,
  tabOfPath,
  tabsMissingData,
} from './editor-tabs';

const ID = '01900000-0000-7000-8000-0000000000b1';

describe('the game editor tabs', () => {
  it('lists every tab once, in the order of the tab bar', () => {
    expect(EDITOR_TABS.map((spec) => spec.label)).toEqual([
      'Basic',
      'Media',
      'Game configuration',
      'Content',
      'SEO',
      'Publication',
      'Builds',
      'Advertising',
      'Analytics',
    ]);
  });

  it('shows only the tabs built so far, and opens on the first of them', () => {
    expect(shownTabs()).toEqual([
      { tab: 'basic', label: 'Basic' },
      { tab: 'media', label: 'Media' },
      { tab: 'configuration', label: 'Game configuration' },
      { tab: 'content', label: 'Content' },
      { tab: 'seo', label: 'SEO' },
      { tab: 'publication', label: 'Publication' },
      { tab: 'builds', label: 'Builds' },
      { tab: 'advertising', label: 'Advertising' },
      { tab: 'analytics', label: 'Analytics', permission: 'analytics.view' },
    ]);
    expect(firstTab()).toBe('basic');
  });

  it('shows the Analytics tab only to admins who may read analytics', () => {
    const labels = (granted: Parameters<typeof shownTabs>[0]): string[] =>
      shownTabs(granted).map((spec) => spec.label);
    expect(labels(['games.view'])).not.toContain('Analytics');
    expect(labels(['games.view', 'analytics.view'])).toContain('Analytics');
  });

  it('puts each publish requirement on the tab where it is filled in', () => {
    expect(Object.keys(REQUIREMENT_TABS).sort()).toEqual([...PUBLISH_REQUIREMENT_KEYS].sort());
    expect(tabsMissingData(['title', 'licenseConfirmed'], 'ZIP_UPLOAD')).toEqual(
      new Set(['basic']),
    );
    expect(tabsMissingData(['icon', 'thumbnail'], 'ZIP_UPLOAD')).toEqual(new Set(['media']));
    expect(tabsMissingData(['orientation', 'supportedDevices'], 'CUSTOM')).toEqual(
      new Set(['configuration']),
    );
    expect(tabsMissingData([], 'ZIP_UPLOAD')).toEqual(new Set());
  });

  it('asks for a build on Builds, and for an external game’s checked address on Game configuration', () => {
    expect(requirementTab('activeBuild', 'ZIP_UPLOAD')).toBe('builds');
    expect(requirementTab('activeBuild', 'FOLDER_UPLOAD')).toBe('builds');
    expect(requirementTab('activeBuild', 'CUSTOM')).toBe('builds');
    expect(requirementTab('activeBuild', 'EXTERNAL_URL')).toBe('configuration');
    expect(requirementTab('icon', 'EXTERNAL_URL')).toBe('media');
    expect(tabsMissingData(['activeBuild', 'title'], 'EXTERNAL_URL')).toEqual(
      new Set(['configuration', 'basic']),
    );
  });

  it('reads the tab from an editor address', () => {
    expect(tabOfPath(`/games/${ID}/builds`)).toBe('builds');
    expect(tabOfPath(`/games/${ID}/configuration`)).toBe('configuration');
    expect(tabOfPath(`/games/${ID}/advertising`)).toBe('advertising');
    expect(tabOfPath(`/games/${ID}`)).toBeNull();
    expect(tabOfPath(`/games/${ID}/history`)).toBeNull();
  });

  it('finds the tab of a page inside it, and knows that page from the tab', () => {
    expect(tabOfPath(`/games/${ID}/builds/${ID}`)).toBe('builds');
    expect(tabOfPath(`/games/builds`)).toBeNull();
    expect(isPageInsideTab(`/games/${ID}/builds/${ID}`)).toBe(true);
    expect(isPageInsideTab(`/games/${ID}/builds`)).toBe(false);
    expect(isPageInsideTab(`/games/${ID}/builds/`)).toBe(false);
    expect(isPageInsideTab(`/games/${ID}/history/${ID}`)).toBe(false);
    expect(isPageInsideTab(`/games/${ID}`)).toBe(false);
  });

  it('lets games.edit change every tab, seo.manage the SEO tab and ads.manage the Advertising tab too', () => {
    expect(tabEditRule('seo')).toEqual({ anyOf: ['games.edit', 'seo.manage'] });
    expect(tabEditRule('advertising')).toEqual({ anyOf: ['games.edit', 'ads.manage'] });
    expect(tabEditRule('basic')).toBe('games.edit');
    expect(tabEditRule(null)).toBe('games.edit');
  });
});
