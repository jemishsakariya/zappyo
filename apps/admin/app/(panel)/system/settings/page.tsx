import { redirect } from 'next/navigation';

import { requirePermission } from '@/lib/permissions.server';
import { routes } from '@/lib/routes';

/** `/system/settings`: opens the first group. */
export default async function SettingsPage(): Promise<never> {
  await requirePermission('settings.manage');
  redirect(routes.settingsGroup('games'));
}
