'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { apiClient } from '@/services/api-client';

/** What the admin is told when the API refuses an action they could start (P8-AD-12). */
export const NO_LONGER_ALLOWED_MESSAGE = 'You are no longer allowed to do this.';

/**
 * A change the API refused with `403 FORBIDDEN` means the admin's permissions changed since the page
 * loaded (kyp/adminpanel/roles-and-permissions.md section 6). Say so once, and load the session again:
 * `router.refresh()` runs the panel layout on the server, which reads the session from the API, so the
 * sidebar and the buttons follow the new permissions, and a page they may no longer open goes to
 * `/no-access`. The action still shows the API's own message where it reports its errors. Reads are left
 * to their screens' error states; a refresh sends no change, so it cannot be refused again.
 */
export function PermissionChangeReload(): null {
  const router = useRouter();

  useEffect(
    () =>
      apiClient.onForbidden(() => {
        // Several refusals at once (a bulk action) are told once.
        if (!currentToasts().some((item) => item.message === NO_LONGER_ALLOWED_MESSAGE)) {
          toast.error(null, NO_LONGER_ALLOWED_MESSAGE);
        }
        router.refresh();
      }),
    [router],
  );

  return null;
}
