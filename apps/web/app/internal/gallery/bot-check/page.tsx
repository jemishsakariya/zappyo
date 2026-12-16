import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { getConfig } from '@/lib/config';

import { BotCheckDemo } from '../_parts/bot-check-demo';
import { GallerySection } from '../_parts/gallery-section';

/*
 * The bot-check widget of the public forms (decision 0029), for review and for its browser test with the
 * faked widget (tests/bot-check.spec.ts). The proxy allows Turnstile on this page as on the forms' pages.
 * It answers only when WEB_ENABLE_GALLERY is true.
 */

export const metadata: Metadata = {
  title: 'Bot check · Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

/** `/internal/gallery/bot-check`. */
export default function BotCheckGalleryPage(): JSX.Element {
  const config = getConfig();
  if (!config.galleryEnabled) {
    notFound();
  }
  return (
    <div className="flex flex-col gap-10 pb-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-mute">Development only</p>
        <h1 className="text-display-list">Bot check</h1>
      </header>

      <GallerySection title="Bot check on a form">
        <BotCheckDemo siteKey={config.botCheckSiteKey} />
      </GallerySection>
    </div>
  );
}
