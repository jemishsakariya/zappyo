/**
 * `pnpm db:seed`: loads the data every environment needs (kyp/backend/database-design.md section 15).
 * Safe to run any number of times.
 */
import { createDatabaseClient } from '../../src/client.js';
import {
  seedAdvertising,
  seedFirstAdmin,
  seedHomepageSections,
  seedNavigationMenus,
  seedPermissionsAndRoles,
  seedPolicyPages,
  seedSettings,
} from '../../src/seed/index.js';
import { readSeedEnvironment } from './lib/env.js';

const environment = readSeedEnvironment();
const database = createDatabaseClient({ url: environment.databaseUrl, poolMax: 2 });
const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

try {
  const report = await seedPermissionsAndRoles(database);
  write(
    `Permissions and roles: ${String(report.permissionsCreated.length)} permissions and ` +
      `${String(report.rolesCreated.length)} roles created; the rest were already there.`,
  );
  if (report.unknownPermissions.length > 0) {
    write(
      `Warning: permissions in the database but not in code: ${report.unknownPermissions.join(', ')}`,
    );
  }

  const settings = await seedSettings(database);
  write(
    settings.groupsCreated.length === 0
      ? 'Settings: every group already exists; nothing changed.'
      : `Settings: defaults created for ${settings.groupsCreated.join(', ')}.`,
  );

  const homepage = await seedHomepageSections(database);
  write(
    homepage.sectionsCreated.length === 0
      ? 'Homepage: sections already exist; nothing changed.'
      : `Homepage: default sections created (${homepage.sectionsCreated.join(', ')}).`,
  );

  const policyPages = await seedPolicyPages(database);
  write(
    policyPages.pagesCreated.length === 0
      ? 'Policy pages: every page already exists; nothing changed.'
      : `Policy pages: drafts created (${policyPages.pagesCreated.join(', ')}); none is public.`,
  );

  // After the policy pages: the footer links to them.
  const navigation = await seedNavigationMenus(database);
  write(
    navigation.menusCreated.length === 0
      ? 'Navigation: menus already exist; nothing changed.'
      : `Navigation: default menus created (${navigation.menusCreated.join(', ')}).`,
  );

  const advertising = await seedAdvertising(database);
  write(
    advertising.providersCreated.length + advertising.placementsCreated.length === 0
      ? 'Advertising: providers and placements already exist; nothing changed.'
      : `Advertising: created providers (${advertising.providersCreated.join(', ') || 'none'}) and ` +
          `placements (${advertising.placementsCreated.join(', ') || 'none'}), all switched off.`,
  );

  if (environment.seedAdminEmail === undefined) {
    write('First admin: skipped (SEED_ADMIN_EMAIL is not set).');
  } else {
    const result = await seedFirstAdmin(database, {
      email: environment.seedAdminEmail,
      adminOrigin: environment.adminOrigin,
    });
    if (result.status === 'already-active') {
      write(`First admin: ${result.email} already has a password; nothing changed.`);
    } else {
      write(
        `First admin: ${result.email}. Open this link once to set the password (valid 72 hours):`,
      );
      write(`  ${result.inviteUrl}`);
    }
  }
  write('Seed finished.');
} finally {
  await database.$disconnect();
}
