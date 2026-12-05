import type { Metadata } from 'next';
import type { JSX } from 'react';

import { NoAccessState } from '@/components/feedback/no-access-state';

export const metadata: Metadata = { title: 'No access' };

/** `/no-access`: where `requirePermission()` sends an admin without the permission. */
export default function NoAccessPage(): JSX.Element {
  return <NoAccessState />;
}
