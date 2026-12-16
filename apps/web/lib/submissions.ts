import { getPublicSettings } from '@/services/settings.service';

import { logServerWarning } from './server-log';

/*
 * Developer submissions are open only while the `submissions.isOpen` setting is on and the
 * `developer-terms` page is published (decision 0028 section 3): the API gives the result as
 * `submissionsOpen` in the public settings. While closed, the homepage's "Make games?" block and the
 * footer's links to `/submit-game` are left out (section 8).
 */

/** Whether developers may submit games. `false` when the settings cannot be read: nothing points at a form. */
export async function submissionsOpen(): Promise<boolean> {
  try {
    return (await getPublicSettings()).submissionsOpen;
  } catch (error) {
    logServerWarning('Could not read the settings; the links to submit a game are hidden', {
      error: String(error),
    });
    return false;
  }
}
