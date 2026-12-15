import { notFound } from 'next/navigation';

import { getPublicSettings } from '@/services/settings.service';

import { logServerWarning } from './server-log';

/*
 * Player accounts exist only while registration is open in the settings (`registrationOpen`, off by
 * default). While it is closed the account pages answer 404 and the header has no "Log in"
 * (kyp/frontend/routing-and-rendering.md section 3; decision FE-0025).
 */

/** Whether player accounts are open. `false` when the settings cannot be read: the site works without. */
export async function accountsOpen(): Promise<boolean> {
  try {
    return (await getPublicSettings()).registrationOpen;
  } catch (error) {
    logServerWarning('Could not read the settings; player accounts are hidden', {
      error: String(error),
    });
    return false;
  }
}

/** Stops an account page with 404 while accounts are closed. */
export async function requireAccountsOpen(): Promise<void> {
  if (!(await accountsOpen())) {
    notFound();
  }
}

/** One text value of a query parameter, or `null` (missing, empty or given twice). */
export function singleParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}
