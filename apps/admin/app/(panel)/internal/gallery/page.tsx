import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { PageHeader } from '@/components/layout/page-header';
import { getEnv } from '@/lib/env';

import { GalleryDemos } from './_parts/gallery-demos';

/*
 * The building-blocks gallery (P1-AD-13): every feedback block in its states, for review and for the
 * browser tests. It answers only when ADMIN_ENABLE_GALLERY is true, which is never the case in production.
 */

export const metadata: Metadata = { title: 'Building blocks' };

export default function GalleryPage(): JSX.Element {
  if (!getEnv().galleryEnabled) {
    notFound();
  }
  return (
    <>
      <PageHeader
        title="Building blocks"
        description="Development only. The shared feedback blocks of the panel in every state."
      />
      <GalleryDemos />
    </>
  );
}
