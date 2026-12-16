import { Scale } from 'lucide-react';
import type { JSX } from 'react';

/**
 * The marker of a page whose starter text a lawyer has not checked yet (P4-BE-12): publishing it asks for
 * a confirmation.
 */
export function LegalReviewMarker(): JSX.Element {
  return (
    <span
      className="inline-flex items-center gap-1 text-body-sm whitespace-nowrap text-warning"
      title="A starter text. Have it checked before publishing."
    >
      <Scale aria-hidden="true" className="size-3.5" />
      Needs legal review
    </span>
  );
}
