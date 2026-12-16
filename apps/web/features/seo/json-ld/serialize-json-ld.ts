import { SCHEMA_CONTEXT, type JsonLdNode } from './types';

/**
 * Characters that could end the `<script>` element or break it in old parsers, written as JSON escapes
 * instead. `JSON.parse` reads them back as the same characters, so the data is unchanged.
 */
const UNSAFE_CHARACTERS: Readonly<Record<string, string>> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/**
 * The text of one `<script type="application/ld+json">`: the nodes as one `@graph`, with every character
 * that could close the script escaped, so a title such as `</script><script>…` stays plain text.
 */
export function serializeJsonLd(nodes: readonly JsonLdNode[]): string {
  const json = JSON.stringify({ '@context': SCHEMA_CONTEXT, '@graph': nodes });
  return json.replace(/[<>&\u2028\u2029]/g, (character) => UNSAFE_CHARACTERS[character] ?? '');
}
