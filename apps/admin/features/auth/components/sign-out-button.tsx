'use client';

import { LogOut } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { useSignOut } from '../hooks/use-sign-out';

/** A "Sign out" button, for screens outside the panel shell (the shell has it in the user menu). */
export function SignOutButton(): JSX.Element {
  const { busy, signOut } = useSignOut();
  return (
    <Button variant="soft" size="sm" disabled={busy} onClick={() => void signOut()}>
      <LogOut aria-hidden="true" />
      {busy ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}
