import type { Metadata } from 'next';
import type { JSX } from 'react';

import { FaqsScreen } from '@/features/faqs';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'FAQs' };

/** `/faqs`. */
export default async function FaqsPage(): Promise<JSX.Element> {
  await requirePermission('faqs.manage');
  return <FaqsScreen />;
}
