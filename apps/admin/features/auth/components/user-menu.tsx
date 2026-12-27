'use client';

import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@zappyo/ui';

import { useAdminSession } from '@/components/providers/session-provider';
import { routes } from '@/lib/routes';

import { useSignOut } from '../hooks/use-sign-out';

/** "Super Admin, Editor" — the names of the admin's roles, or a plain word when there are none. */
export function rolesLabel(roles: readonly { name: string }[]): string {
  return roles.length === 0 ? 'No roles' : roles.map((role) => role.name).join(', ');
}

/**
 * The menu at the right of the top bar (kyp/adminpanel/ui-ux.md section 2): the admin's name and roles,
 * a link to My account, and Sign out. Its button is as high and as round as the theme button beside it.
 */
export function UserMenu(): JSX.Element {
  const { admin, roles } = useAdminSession();
  const { busy, signOut } = useSignOut();

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="soft"
          className="max-md:px-2.5"
          aria-label={`Account menu for ${admin.displayName}`}
        >
          <UserRound aria-hidden="true" className="size-4.5" />
          <span className="hidden max-w-40 truncate md:inline">{admin.displayName}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-mute" />
        </Button>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>
          <span className="truncate text-body-sm font-bold">{admin.displayName}</span>
          <span className="truncate text-caption text-mute">{admin.email}</span>
          <span className="truncate text-caption text-mute">{rolesLabel(roles)}</span>
        </MenuLabel>
        <MenuSeparator />
        <MenuItem asChild>
          <Link href={routes.account()}>
            <UserRound aria-hidden="true" />
            My account
          </Link>
        </MenuItem>
        <MenuItem
          disabled={busy}
          onSelect={() => {
            void signOut();
          }}
        >
          <LogOut aria-hidden="true" />
          {busy ? 'Signing out…' : 'Sign out'}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
