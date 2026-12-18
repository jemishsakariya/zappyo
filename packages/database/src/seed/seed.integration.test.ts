import { createHash } from 'node:crypto';

import {
  AD_PROVIDER_KEYS,
  defaultPermissionsOf,
  PERMISSION_KEYS,
  SETTINGS_DEFAULTS,
  SETTINGS_GROUP_KEYS,
  SYSTEM_AD_PLACEMENT_KEYS,
  SYSTEM_ROLES,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from '../client.js';
import { isUniqueConstraintError } from '../errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from '../testing/index.js';
import {
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_NAVIGATION_MENUS,
  POLICY_PAGES,
  seedAdvertising,
  seedFirstAdmin,
  seedHomepageSections,
  seedNavigationMenus,
  seedPermissionsAndRoles,
  seedPolicyPages,
  seedSettings,
} from './index.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

async function snapshot(): Promise<unknown> {
  return {
    permissions: await database.permission.findMany({ orderBy: { key: 'asc' } }),
    roles: await database.role.findMany({ orderBy: { key: 'asc' } }),
    rolePermissions: await database.rolePermission.findMany({
      orderBy: [{ roleId: 'asc' }, { permissionId: 'asc' }],
      select: { roleId: true, permissionId: true },
    }),
  };
}

async function permissionsOfRole(roleKey: string): Promise<string[]> {
  const rows = await database.rolePermission.findMany({
    where: { role: { key: roleKey } },
    select: { permission: { select: { key: true } } },
  });
  return rows.map((row) => row.permission.key).toSorted();
}

describe('seedPermissionsAndRoles', () => {
  it('has seeded every permission in code and the eight roles with their default permissions', async () => {
    const keys = (await database.permission.findMany({ select: { key: true } })).map(
      (row) => row.key,
    );

    expect(keys.toSorted()).toEqual([...PERMISSION_KEYS].toSorted());
    for (const role of SYSTEM_ROLES) {
      expect(await permissionsOfRole(role.key)).toEqual([...defaultPermissionsOf(role)].toSorted());
    }
    const roles = await database.role.findMany({ where: { isSystem: true } });
    expect(roles).toHaveLength(8);
  });

  it('gives the same rows when run again', async () => {
    const before = await snapshot();

    const report = await seedPermissionsAndRoles(database);

    expect(report).toEqual({ permissionsCreated: [], rolesCreated: [], unknownPermissions: [] });
    const after = await snapshot();
    expect(after).toEqual(before);
  });

  it('keeps permissions the owner removed from a role, but adds a permission new in code to its roles', async () => {
    // The owner takes `media.manage` away from Content Manager.
    await database.rolePermission.deleteMany({
      where: { role: { key: 'content-manager' }, permission: { key: 'media.manage' } },
    });
    // `contact.manage` is "new": it is not in the table yet.
    await database.rolePermission.deleteMany({ where: { permission: { key: 'contact.manage' } } });
    await database.permission.delete({ where: { key: 'contact.manage' } });

    const report = await seedPermissionsAndRoles(database);

    expect(report.permissionsCreated).toEqual(['contact.manage']);
    const contentManager = await permissionsOfRole('content-manager');
    expect(contentManager).toContain('contact.manage');
    expect(contentManager).not.toContain('media.manage');
    expect(await permissionsOfRole('super-admin')).toContain('contact.manage');
    expect(await permissionsOfRole('administrator')).toContain('contact.manage');
  });

  it('reports a permission that is no longer in code instead of deleting it', async () => {
    await database.permission.create({
      data: { key: 'old.thing', description: 'Removed from code', groupName: 'Old' },
    });

    const report = await seedPermissionsAndRoles(database);

    expect(report.unknownPermissions).toEqual(['old.thing']);
    await database.permission.delete({ where: { key: 'old.thing' } });
  });
});

describe('admin email uniqueness', () => {
  it('refuses an email with capital letters (emails are stored lowercase)', async () => {
    await expect(
      database.adminUser.create({ data: { email: 'Someone@Example.com', displayName: 'Someone' } }),
    ).rejects.toThrow(/admin_users_email_lowercase_check/);
  });

  it('refuses the same email twice, but allows it again after the first is soft-deleted', async () => {
    const first = await database.adminUser.create({
      data: { email: 'twice@example.com', displayName: 'First' },
    });

    const duplicate = await database.adminUser
      .create({ data: { email: 'twice@example.com', displayName: 'Second' } })
      .catch((error: unknown) => error);
    expect(isUniqueConstraintError(duplicate)).toBe(true);

    await database.adminUser.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    await expect(
      database.adminUser.create({ data: { email: 'twice@example.com', displayName: 'Again' } }),
    ).resolves.toMatchObject({ email: 'twice@example.com' });
  });
});

describe('seedFirstAdmin', () => {
  const options = { email: ' First.Admin@Example.com ', adminOrigin: 'http://localhost:3001' };

  it('creates a Super Admin without a password and returns a one-time invite link', async () => {
    const result = await seedFirstAdmin(database, options);

    expect(result.status).toBe('invited');
    const inviteUrl = new URL(result.status === 'invited' ? result.inviteUrl : '');
    expect(inviteUrl.origin + inviteUrl.pathname).toBe('http://localhost:3001/reset-password');
    const token = inviteUrl.searchParams.get('token') ?? '';
    const admin = await database.adminUser.findFirstOrThrow({
      where: { email: 'first.admin@example.com' },
      include: { roles: { include: { role: true } }, authTokens: true },
    });
    expect(admin.passwordHash).toBeNull();
    expect(admin.roles.map((link) => link.role.key)).toEqual(['super-admin']);
    expect(admin.authTokens).toHaveLength(1);
    expect(admin.authTokens[0]?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(admin.authTokens[0]?.tokenHash).not.toContain(token);
  });

  it('replaces the open invite when run again, keeping one admin', async () => {
    await seedFirstAdmin(database, options);

    const admins = await database.adminUser.findMany({
      where: { email: 'first.admin@example.com' },
    });
    const tokens = await database.adminAuthToken.findMany({
      where: { adminUserId: admins[0]?.id ?? '' },
    });
    expect(admins).toHaveLength(1);
    expect(tokens).toHaveLength(1);
  });

  it('changes nothing once the admin has set a password', async () => {
    await database.adminUser.updateMany({
      where: { email: 'first.admin@example.com' },
      data: { passwordHash: '$argon2id$placeholder' },
    });
    const before = await database.adminAuthToken.findMany();

    const result = await seedFirstAdmin(database, options);

    expect(result).toEqual({ status: 'already-active', email: 'first.admin@example.com' });
    expect(await database.adminAuthToken.findMany()).toEqual(before);
  });
});

describe('seedSettings', () => {
  it('creates every group with its defaults, then keeps what admins saved', async () => {
    // The test template is already seeded; start from an empty table.
    await database.siteSetting.deleteMany();
    expect(await seedSettings(database)).toEqual({ groupsCreated: [...SETTINGS_GROUP_KEYS] });
    const rows = await database.siteSetting.findMany();
    expect(Object.fromEntries(rows.map((row) => [row.groupKey, row.value]))).toEqual(
      SETTINGS_DEFAULTS,
    );

    await database.siteSetting.update({
      where: { groupKey: 'general' },
      data: { value: { ...SETTINGS_DEFAULTS.general, siteName: 'Changed by an admin' } },
    });
    await database.siteSetting.delete({ where: { groupKey: 'maintenance' } });
    expect(await seedSettings(database)).toEqual({ groupsCreated: ['maintenance'] });
    const general = await database.siteSetting.findUniqueOrThrow({
      where: { groupKey: 'general' },
    });
    expect(general.value).toMatchObject({ siteName: 'Changed by an admin' });
  });
});

describe('seedHomepageSections', () => {
  it('creates the prototype layout once, in order, and never again on a homepage that has sections', async () => {
    expect(await database.homepageSection.count()).toBe(0);

    const first = await seedHomepageSections(database);
    const rows = await database.homepageSection.findMany({ orderBy: { sortOrder: 'asc' } });

    expect(first.sectionsCreated).toEqual(DEFAULT_HOMEPAGE_SECTIONS.map((section) => section.key));
    expect(rows.map((row) => [row.key, row.type])).toEqual([
      ['featured', 'FEATURED'],
      ['continue-playing', 'RECENTLY_PLAYED'],
      ['trending', 'TRENDING'],
      ['home-leaderboard', 'AD_SLOT'],
      ['new-this-week', 'NEW'],
      ['popular-categories', 'CATEGORIES'],
      ['most-played', 'MOST_PLAYED'],
      ['intro', 'SEO_TEXT'],
      ['developer-cta', 'DEVELOPER_CTA'],
    ]);
    expect(rows[0]?.settings).toEqual({ source: 'AUTOMATIC', limit: 5, label: 'Game of the week' });

    await database.homepageSection.delete({ where: { key: 'trending' } });
    expect((await seedHomepageSections(database)).sectionsCreated).toEqual([]);
    expect(await database.homepageSection.count()).toBe(DEFAULT_HOMEPAGE_SECTIONS.length - 1);
  });
});

describe('seedPolicyPages', () => {
  it('creates every policy page once as a flagged draft with its first revision, and never again', async () => {
    const first = await seedPolicyPages(database);
    expect(first.pagesCreated).toEqual(POLICY_PAGES.map((policy) => policy.slug));

    const rows = await database.contentPage.findMany({
      where: { slug: { in: first.pagesCreated } },
      select: { id: true, slug: true, status: true, needsLegalReview: true, publishedAt: true },
    });
    expect(rows).toHaveLength(POLICY_PAGES.length);
    expect(rows.every((row) => row.status === 'DRAFT' && row.publishedAt === null)).toBe(true);
    // The pages with legal weight wait for the lawyer (kyp/security.md); the footer's slugs are among them.
    expect(
      rows
        .filter((row) => row.needsLegalReview)
        .map((row) => row.slug)
        .toSorted(),
    ).toEqual([
      'cookie-policy',
      'copyright-and-takedown',
      'developer-terms',
      'privacy-policy',
      'submission-guidelines',
      'terms-and-conditions',
    ]);
    expect(rows.map((row) => row.slug)).toContain('about-us');
    expect(
      await database.contentRevision.count({
        where: {
          entityType: 'CONTENT_PAGE',
          entityId: { in: rows.map((row) => row.id) },
          revisionNumber: 1,
        },
      }),
    ).toBe(POLICY_PAGES.length);

    // An admin edits one page and deletes another; a later seed changes neither and adds nothing.
    await database.contentPage.update({
      where: { id: rows.find((row) => row.slug === 'about-us')?.id ?? '' },
      data: { title: 'About Zappyo' },
    });
    await database.contentPage.update({
      where: { id: rows.find((row) => row.slug === 'disclaimer')?.id ?? '' },
      data: { deletedAt: new Date() },
    });
    expect((await seedPolicyPages(database)).pagesCreated).toEqual([]);
    expect(await database.contentPage.count({ where: { slug: 'disclaimer' } })).toBe(1);
    expect((await database.contentPage.findFirst({ where: { slug: 'about-us' } }))?.title).toBe(
      'About Zappyo',
    );
  });
});

describe('seedNavigationMenus', () => {
  it('creates the default menus once, with page links by id, and never again once menus exist', async () => {
    // Runs after seedPolicyPages above, as `pnpm db:seed` does.
    const first = await seedNavigationMenus(database);
    expect(first.menusCreated).toEqual(DEFAULT_NAVIGATION_MENUS.map((menu) => menu.key));

    const menus = await database.navigationMenu.findMany({
      orderBy: [{ location: 'asc' }, { sortOrder: 'asc' }],
      select: {
        key: true,
        location: true,
        sortOrder: true,
        items: {
          orderBy: { sortOrder: 'asc' },
          select: { label: true, linkType: true, target: true, icon: true },
        },
      },
    });
    expect(menus.map((menu) => [menu.key, menu.location, menu.sortOrder])).toEqual([
      ['header', 'HEADER', 0],
      ['sidebar', 'SIDEBAR', 0],
      ['footer-games', 'FOOTER', 0],
      ['footer-company', 'FOOTER', 1],
      ['footer-legal', 'FOOTER', 2],
      ['social', 'SOCIAL', 0],
    ]);
    const sidebar = menus.find((menu) => menu.key === 'sidebar');
    expect(sidebar?.items.map((item) => [item.label, item.target, item.icon])).toEqual([
      ['Home', '/', 'home'],
      ['Recently played', '/recently-played', 'recently-played'],
      ['New games', '/new-games', 'new-games'],
      ['Popular', '/popular-games', 'popular'],
      ['Favorites', '/favorites', 'favorites'],
    ]);
    const company = menus.find((menu) => menu.key === 'footer-company');
    expect(company?.items.map((item) => [item.label, item.linkType])).toEqual([
      ['About us', 'PAGE'],
      ['Blog', 'INTERNAL_PATH'],
      ['Contact us', 'INTERNAL_PATH'],
      ['Submit a game', 'INTERNAL_PATH'],
    ]);
    expect(company?.items.slice(1).map((item) => item.target)).toEqual([
      '/blog',
      '/contact-us',
      '/submit-game',
    ]);
    const privacy = await database.contentPage.findFirstOrThrow({
      where: { slug: 'privacy-policy' },
    });
    const legal = menus.find((menu) => menu.key === 'footer-legal');
    expect(legal?.items[0]).toEqual({
      label: 'Privacy policy',
      linkType: 'PAGE',
      target: privacy.id,
      icon: null,
    });

    await database.navigationMenu.delete({ where: { key: 'social' } });
    expect((await seedNavigationMenus(database)).menusCreated).toEqual([]);
    expect(await database.navigationMenu.count()).toBe(DEFAULT_NAVIGATION_MENUS.length - 1);
  });
});

describe('seedAdvertising', () => {
  it('creates the providers and the six system placements switched off, and only missing rows again', async () => {
    // The test template is already seeded; start from empty tables.
    await database.adProvider.deleteMany();
    await database.adPlacement.deleteMany();

    expect(await seedAdvertising(database)).toEqual({
      providersCreated: [...AD_PROVIDER_KEYS],
      placementsCreated: [...SYSTEM_AD_PLACEMENT_KEYS],
    });
    const providers = await database.adProvider.findMany({ orderBy: { key: 'asc' } });
    expect(providers.every((provider) => !provider.isEnabled)).toBe(true);
    const placements = await database.adPlacement.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(placements.map((placement) => placement.key)).toEqual(SYSTEM_AD_PLACEMENT_KEYS);
    expect(placements.every((placement) => placement.isSystem && !placement.isEnabled)).toBe(true);
    expect(placements[1]).toMatchObject({
      key: 'category_infeed',
      desktopWidth: 970,
      desktopHeight: 90,
      phoneWidth: 300,
      phoneHeight: 250,
      devices: ['DESKTOP', 'PHONE'],
    });

    // An admin's change stays; a deleted row comes back.
    await database.adPlacement.update({
      where: { key: 'game_sidebar' },
      data: { isEnabled: true, desktopHeight: 600 },
    });
    await database.adProvider.delete({ where: { key: 'h5_games_ads' } });
    expect(await seedAdvertising(database)).toEqual({
      providersCreated: ['h5_games_ads'],
      placementsCreated: [],
    });
    expect(
      await database.adPlacement.findUniqueOrThrow({ where: { key: 'game_sidebar' } }),
    ).toMatchObject({ isEnabled: true, desktopHeight: 600 });
  });

  it('keeps placement keys and provider keys unique, and one report row per day and dimensions', async () => {
    const placement = await database.adPlacement.findUniqueOrThrow({
      where: { key: 'home_leaderboard' },
    });
    await expect(
      database.adPlacement.create({
        data: {
          key: placement.key,
          name: 'Again',
          pageTypes: ['home'],
          devices: ['DESKTOP'],
          desktopWidth: 1,
          desktopHeight: 1,
          phoneWidth: 1,
          phoneHeight: 1,
        },
      }),
    ).rejects.toSatisfy(isUniqueConstraintError);
    await expect(
      database.adProvider.create({ data: { key: 'adsense_display' } }),
    ).rejects.toSatisfy(isUniqueConstraintError);

    const row = {
      providerKey: 'adsense_display' as const,
      reportDate: new Date('2026-12-01'),
      dimensionKey: 'home_leaderboard|||',
      placementKey: 'home_leaderboard',
      impressions: 10n,
    };
    await database.adReportingSnapshot.create({ data: row });
    await expect(database.adReportingSnapshot.create({ data: row })).rejects.toSatisfy(
      isUniqueConstraintError,
    );
  });
});
