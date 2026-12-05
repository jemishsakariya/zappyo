import type { Metadata } from 'next';
import type { JSX } from 'react';

import { robotsFor } from '@/lib/robots';
import { getPublicSettings } from '@/services/settings.service';

/** Not indexed in any environment until the real homepage arrives (P3-FE-04). */
export function generateMetadata(): Metadata {
  return {
    robots: robotsFor({ index: false, follow: true }),
  };
}

/** Home. A placeholder until the homepage is built in Phase 3: the shell and a short "coming soon" block. */
export default async function HomePage(): Promise<JSX.Element> {
  const settings = await getPublicSettings();

  return (
    <section className="flex flex-col items-start gap-3 rounded-3xl bg-surf p-8">
      <p className="label-mono text-mute">Coming soon</p>
      <h1 className="text-display-list">{settings.siteName}</h1>
      <p className="max-w-150 text-body-lg text-mute">{settings.tagline}</p>
      <p className="max-w-150 text-body text-mute">
        We are getting the games ready. Come back soon to play free browser games on any device.
      </p>
    </section>
  );
}
