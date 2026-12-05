import type { JSX } from 'react';

/** Marks a role that comes with Zappyo: it cannot be deleted. */
export function BuiltInTag(): JSX.Element {
  return (
    <span className="rounded-full bg-surf2 px-2 py-0.5 text-meta font-semibold text-mute">
      Built-in
    </span>
  );
}
