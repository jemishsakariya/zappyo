'use client';

import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { loadPage } from '@/lib/browser-navigation';
import { routes } from '@/lib/routes';
import { apiClient } from '@/services/api-client';
import { clearServerState } from '@/services/query-client';

/**
 * Sign out (kyp/adminpanel/roles-and-permissions.md section 7): end the session on the server, empty the
 * server-state cache, forget the CSRF token, then load `/login` as a new page so nothing of the panel
 * stays in memory. The Back button then asks the server again, which sends it to sign in.
 */
export function SignOutButton(): JSX.Element {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function signOut(): Promise<void> {
    setBusy(true);
    try {
      await apiClient.sendWithoutData('POST', '/auth/logout');
    } catch {
      // The session may already be over. Signing out here still has to leave nothing behind.
    }
    clearServerState(queryClient);
    apiClient.setCsrfToken(null);
    loadPage(routes.login());
  }

  return (
    <Button variant="soft" size="sm" disabled={busy} onClick={() => void signOut()}>
      <LogOut aria-hidden="true" />
      {busy ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}
