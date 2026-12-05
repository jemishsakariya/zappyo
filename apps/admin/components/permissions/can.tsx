'use client';

import type { JSX, ReactNode } from 'react';

import { useCan } from '@/hooks/use-can';
import type { PermissionRule } from '@/lib/permissions';

type CanProps = {
  permission: PermissionRule;
  children: ReactNode;
  /** Shown instead when the permission is missing; nothing by default. */
  fallback?: ReactNode;
};

/** Shows its children only to an admin who has the permission: `<Can permission="games.publish">`. */
export function Can({ permission, children, fallback = null }: CanProps): JSX.Element {
  return <>{useCan(permission) ? children : fallback}</>;
}
