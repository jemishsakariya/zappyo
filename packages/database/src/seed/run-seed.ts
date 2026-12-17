/**
 * The seed steps with a line of output for each (kyp/backend/database-design.md section 15). Shared by
 * `pnpm db:seed` (prisma/seed/seed.ts) and the production `migrate` image (infrastructure/migrate), so
 * both load exactly the same data. Every step is safe to run any number of times.
 */
import type { DatabaseClient } from '../client.js';
import { seedAdvertising } from './advertising.js';
import { seedFirstAdmin } from './first-admin.js';
import { seedHomepageSections } from './homepage.js';
import { seedNavigationMenus } from './navigation.js';
import { seedPolicyPages } from './policy-pages.js';
import { seedPermissionsAndRoles } from './reference-data.js';
import { seedSettings } from './settings.js';

/** Where the seed writes its progress, one line at a time. */
export type SeedLineWriter = (line: string) => void;

/**
 * The data every environment needs: permissions and roles, settings, the homepage sections, the policy
 * page drafts, the menus and the ad providers (all switched off). Never demo data (decision 0024).
 */
export async function seedReferenceData(
  database: DatabaseClient,
  write: SeedLineWriter,
): Promise<void> {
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
}

/**
 * The first Super Admin: an invite link to set the password, or nothing when the admin already has one.
 * The link is written with `write`; whoever runs the seed passes it on to the admin.
 */
export async function seedFirstAdminWithReport(
  database: DatabaseClient,
  options: { email: string; adminOrigin: string },
  write: SeedLineWriter,
): Promise<void> {
  const result = await seedFirstAdmin(database, options);
  if (result.status === 'already-active') {
    write(`First admin: ${result.email} already has a password; nothing changed.`);
    return;
  }
  write(`First admin: ${result.email}. Open this link once to set the password (valid 72 hours):`);
  write(`  ${result.inviteUrl}`);
}
