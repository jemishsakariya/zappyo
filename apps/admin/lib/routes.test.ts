import { describe, expect, it } from 'vitest';

import {
  isBuildPreviewPath,
  isPreviewPath,
  isSubmissionPreviewPath,
  publicSite,
  routes,
} from './routes';

describe('routes', () => {
  it('builds the sign-in paths with an encoded page to return to', () => {
    expect(routes.login()).toBe('/login');
    expect(routes.login('/')).toBe('/login');
    expect(routes.login('/system/admin-users?page=2')).toBe(
      '/login?next=%2Fsystem%2Fadmin-users%3Fpage%3D2',
    );
    expect(routes.loginTwoFactor('/account')).toBe('/login/two-factor?next=%2Faccount');
    expect(routes.accountTwoFactor()).toBe('/account/two-factor');
  });

  it('builds the game paths with the id made safe for the path', () => {
    expect(routes.games()).toBe('/games');
    expect(routes.game('a/b')).toBe('/games/a%2Fb');
    expect(routes.newGame()).toBe('/games/new');
    expect(routes.gamesBin()).toBe('/games/trash');
    expect(routes.pagesBin()).toBe('/pages/trash');
    expect(routes.blogPostsBin()).toBe('/blog/posts/trash');
    expect(routes.gameTab('a/b', 'builds')).toBe('/games/a%2Fb/builds');
    expect(routes.gameBuild('a/b', 'c?d')).toBe('/games/a%2Fb/builds/c%3Fd');
    expect(routes.gameBuildPreview('a/b', 'c?d')).toBe('/games/a%2Fb/builds/c%3Fd/preview');
  });

  it('knows a build preview address, and nothing else, as one', () => {
    expect(isBuildPreviewPath(routes.gameBuildPreview('g1', 'b1'))).toBe(true);
    expect(isBuildPreviewPath('/games/g1/builds/b1/preview/')).toBe(true);
    for (const path of [
      routes.gameBuild('g1', 'b1'),
      '/games/g1/builds/preview',
      '/games/g1/builds/b1/preview/x',
      '/games/g1/builds/b1/previews',
      '/x/games/g1/builds/b1/preview',
      '/games//builds/b1/preview',
    ]) {
      expect(isBuildPreviewPath(path)).toBe(false);
    }
  });

  it('builds the submission paths, and knows both kinds of preview as previews', () => {
    expect(routes.submissions()).toBe('/submissions');
    expect(routes.submission('a/b')).toBe('/submissions/a%2Fb');
    expect(routes.submissionPreview('a/b')).toBe('/submissions/a%2Fb/preview');
    expect(isSubmissionPreviewPath(routes.submissionPreview('s1'))).toBe(true);
    expect(isSubmissionPreviewPath('/submissions/s1/preview/')).toBe(true);
    expect(isPreviewPath(routes.submissionPreview('s1'))).toBe(true);
    expect(isPreviewPath(routes.gameBuildPreview('g1', 'b1'))).toBe(true);
    for (const path of [
      routes.submissions(),
      routes.submission('s1'),
      '/submissions/preview',
      '/submissions//preview',
      '/submissions/s1/preview/x',
      '/x/submissions/s1/preview',
      routes.gameBuild('g1', 'b1'),
    ]) {
      expect(isPreviewPath(path), path).toBe(false);
    }
    // The build preview check stays the build's own: the game editor names its crumb from it.
    expect(isBuildPreviewPath(routes.submissionPreview('s1'))).toBe(false);
  });

  it('builds the advertising paths', () => {
    expect(routes.ads()).toBe('/ads');
    expect(routes.adProviders()).toBe('/ads/providers');
    expect(routes.adProvider('p/1')).toBe('/ads/providers/p%2F1');
    expect(routes.adPlacements()).toBe('/ads/placements');
    expect(routes.adUnits()).toBe('/ads/units');
    expect(routes.adCampaigns()).toBe('/ads/campaigns');
    expect(routes.adRules()).toBe('/ads/settings');
    expect(routes.adsTxt()).toBe('/ads/ads-txt');
    expect(routes.adConsent()).toBe('/ads/consent');
    expect(routes.adReports()).toBe('/ads/reports');
    expect(routes.gameTab('g1', 'advertising')).toBe('/games/g1/advertising');
  });

  it('builds the homepage and collection paths', () => {
    expect(routes.homepage()).toBe('/homepage');
    expect(routes.seoSettings()).toBe('/seo/settings');
    expect(routes.redirects()).toBe('/seo/redirects');
    expect(routes.robots()).toBe('/seo/robots');
    expect(routes.missingMetadata()).toBe('/seo/missing-metadata');
    expect(routes.brokenLinks()).toBe('/seo/broken-links');
    expect(routes.editTag('tag 1')).toBe('/tags?edit=tag%201');
    expect(routes.page('p1')).toBe('/pages/p1');
    expect(routes.pageRevisions('p1')).toBe('/pages/p1/revisions');
    expect(routes.blogPost('b1')).toBe('/blog/posts/b1');
    expect(routes.blogPostRevisions('b1')).toBe('/blog/posts/b1/revisions');
    expect(routes.blogCategories()).toBe('/blog/categories');
    expect(routes.blogTags()).toBe('/blog/tags');
    expect(routes.blogAuthors()).toBe('/blog/authors');
    expect(routes.faqs()).toBe('/faqs');
    expect(routes.navigation()).toBe('/navigation');
    expect(routes.collections()).toBe('/collections');
    expect(routes.newCollection()).toBe('/collections/new');
    expect(routes.collection('a/b')).toBe('/collections/a%2Fb');
  });

  it('builds the settings paths, the screen and each group', () => {
    expect(routes.settings()).toBe('/system/settings');
    expect(routes.settingsGroup('games')).toBe('/system/settings/games');
    expect(routes.settingsGroup('email')).toBe('/system/settings/email');
    expect(routes.settingsGroup('submissions')).toBe('/system/settings/submissions');
    expect(routes.settingsGroup('contact')).toBe('/system/settings/contact');
  });

  it('builds the Phase 6 paths, the inboxes with the item whose drawer is open (BE-0028)', () => {
    expect(routes.submissions()).toBe('/submissions');
    expect(routes.developers()).toBe('/developers');
    expect(routes.developer('d 1')).toBe('/developers/d%201');
    expect(routes.contactInbox()).toBe('/inbox/contact');
    expect(routes.contactInbox('c/1')).toBe('/inbox/contact?open=c%2F1');
    expect(routes.gameReportsInbox()).toBe('/inbox/game-reports');
    expect(routes.gameReportsInbox('r1')).toBe('/inbox/game-reports?open=r1');
  });

  it('builds the public addresses of games, categories and collections from the website origin', () => {
    const origin = 'https://site.example.test';
    expect(publicSite.game(origin, 'car-racing')).toBe(
      'https://site.example.test/games/car-racing',
    );
    expect(publicSite.category(origin, 'action')).toBe('https://site.example.test/category/action');
    expect(publicSite.collection(origin, 'racing-picks')).toBe(
      'https://site.example.test/collection/racing-picks',
    );
    expect(publicSite.game(origin, 'a/b')).toBe('https://site.example.test/games/a%2Fb');
  });
});
