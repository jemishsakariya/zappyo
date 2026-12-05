import type { JSX } from 'react';

/**
 * Placeholder until the guarded dashboard (P1-AD-08 moves `/` into the `(panel)` group, P1-AD-20 builds
 * the welcome dashboard).
 */
export default function HomePage(): JSX.Element {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-150 flex-col justify-center gap-2 p-6">
      <h1 className="text-title-section">Zappyo Admin</h1>
      <p className="text-body-sm text-mute">The admin panel is being built.</p>
    </main>
  );
}
