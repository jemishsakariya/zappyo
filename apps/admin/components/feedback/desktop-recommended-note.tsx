import { Monitor } from 'lucide-react';
import type { JSX } from 'react';

/**
 * "A desktop is recommended for this.", shown only under 768 px (the `md` width, kyp/adminpanel/ui-ux.md
 * section 14) on the screens that work on a phone but are easier on a larger screen: the game upload and
 * the game preview (P8-AD-13). CSS hides it from the `md` width up, so it needs no width check in code.
 */
export function DesktopRecommendedNote(): JSX.Element {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm text-ink md:hidden"
    >
      <Monitor aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mute" />
      <span>A desktop is recommended for this.</span>
    </p>
  );
}
