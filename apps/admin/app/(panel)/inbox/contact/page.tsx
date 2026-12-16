import type { Metadata } from 'next';
import type { JSX } from 'react';

import { ContactInboxScreen } from '@/features/contact';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Contact messages' };

/** `/inbox/contact`; `?open={id}` opens a message (BE-0028). */
export default async function ContactInboxPage(): Promise<JSX.Element> {
  await requirePermission('contact.manage');
  return <ContactInboxScreen />;
}
