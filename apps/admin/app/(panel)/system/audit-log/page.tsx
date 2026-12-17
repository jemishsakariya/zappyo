import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AuditLogScreen } from '@/features/audit-logs';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Audit log' };

/** `/system/audit-log`; `?open={id}` opens an entry (P7-AD-06). */
export default async function AuditLogPage(): Promise<JSX.Element> {
  await requirePermission('audit-logs.view');
  return <AuditLogScreen />;
}
