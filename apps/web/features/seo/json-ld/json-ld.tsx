import type { JSX } from 'react';

import { serializeJsonLd } from './serialize-json-ld';
import type { JsonLdNode } from './types';

export type JsonLdProps = {
  /** The page's nodes; a `null` (a type turned off, or nothing to say) is left out. */
  nodes: readonly (JsonLdNode | null)[];
  /** The request's CSP nonce: every inline script carries it. */
  nonce: string | undefined;
};

/**
 * One `<script type="application/ld+json">` with the page's structured data, rendered on the server.
 * Nothing when there are no nodes.
 */
export function JsonLd({ nodes, nonce }: JsonLdProps): JSX.Element | null {
  const present = nodes.filter((node): node is JsonLdNode => node !== null);
  if (present.length === 0) {
    return null;
  }
  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      // The serializer escapes every character that could end the script (`<`, `>`, `&`).
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(present) }}
    />
  );
}
