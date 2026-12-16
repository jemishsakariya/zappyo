import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import { RichText } from '@/components/rich-text';
import { getConfig } from '@/lib/config';

import { GallerySection } from '../_parts/gallery-section';

/*
 * Content blocks of the gallery (P4-FE-07): rich text as an admin writes it, for review and for the browser
 * tests of headings, tables and links. It answers only when WEB_ENABLE_GALLERY is true.
 */

export const metadata: Metadata = {
  title: 'Content · Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

const SAMPLE_COLUMNS = ['Game', 'Genre', 'Players', 'Controls', 'Devices', 'Saves', 'Released'];
const SAMPLE_ROWS = [
  ['Turbo Kart', 'Racing', '1–4', 'Arrow keys', 'Desktop, phone', 'In the browser', '2026'],
  ['Neon Drift', 'Racing', '1', 'Mouse', 'Desktop', 'None', '2025'],
];

/** Rich text with every allowed block, a wide table, two headings with the same text and an unsafe part. */
const SAMPLE_RICH_TEXT = [
  '<h2>How to play</h2>',
  '<p>Steer with the arrow keys and <strong>hold Space</strong> to drift. Read the <a href="/faq">FAQ</a> or the <a href="https://example.com/guide">full guide</a>.</p>',
  '<h3>Controls</h3>',
  '<ul><li>Arrow keys: steer</li><li>Space: drift</li></ul>',
  '<ol><li>Pick a car</li><li>Pick a track</li></ol>',
  '<blockquote><p>The best kart game in a browser.</p></blockquote>',
  '<h2>How to play</h2>',
  `<table><thead><tr>${SAMPLE_COLUMNS.map((column) => `<th>${column}</th>`).join('')}</tr></thead><tbody>${SAMPLE_ROWS.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  '<p onclick="alert(1)">After the table.<script>alert(1)</script></p>',
].join('');

/** `/internal/gallery/content`. */
export default function ContentGalleryPage(): JSX.Element {
  if (!getConfig().galleryEnabled) {
    notFound();
  }
  return (
    <div className="flex flex-col gap-10 pb-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-mute">Development only</p>
        <h1 className="text-display-list">Content</h1>
      </header>

      <GallerySection title="Rich text">
        <div data-testid="rich-text-sample">
          <RichText html={SAMPLE_RICH_TEXT} />
        </div>
      </GallerySection>
    </div>
  );
}
