/**
 * The shape of schema.org JSON-LD (kyp/frontend/seo.md section 7): plain JSON values, each node with its
 * `@type`. Kept small on purpose: the builders in this folder are the only places that make nodes.
 */
export type JsonLdValue =
  string | number | boolean | readonly JsonLdValue[] | { readonly [key: string]: JsonLdValue };

export type JsonLdNode = { readonly '@type': string } & { readonly [key: string]: JsonLdValue };

/** The schema.org vocabulary every page's structured data uses. */
export const SCHEMA_CONTEXT = 'https://schema.org';
