import type { JSX } from 'react';

import { getPublicSettings } from '@/services/settings.service';

/** Home. A placeholder until the homepage is built in Phase 3; it shows the site name from the settings. */
export default async function HomePage(): Promise<JSX.Element> {
  const settings = await getPublicSettings();

  return (
    <section className="flex flex-col gap-2">
      <p className="label-mono text-mute">Coming soon</p>
      <h1 className="text-display-list">{settings.siteName}</h1>
      <p className="text-body text-mute">{settings.tagline}</p>
    </section>
  );
}
