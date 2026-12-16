/**
 * Title templates of the `seo` settings group (kyp/frontend/seo.md section 2). A template is text with
 * variables in braces: `{title}` (the item's own title or name), `{siteName}` and `{tagline}`. The API fills
 * them; the admin panel fills them too for its preview, with the same function.
 */
import { z } from 'zod';

export const TITLE_TEMPLATE_VARIABLES = ['title', 'siteName', 'tagline'] as const;
export type TitleTemplateVariable = (typeof TITLE_TEMPLATE_VARIABLES)[number];

/** The page types with a template of their own. `list` is a fixed list page such as New Games. */
export const SEO_TITLE_TEMPLATE_KEYS = [
  'home',
  'game',
  'category',
  'tag',
  'collection',
  'list',
  'page',
  'blogPost',
] as const;
export type SeoTitleTemplateKey = (typeof SEO_TITLE_TEMPLATE_KEYS)[number];

const VARIABLE_PATTERN = /\{([^{}]*)\}/g;

function usesKnownVariablesOnly(template: string): boolean {
  return [...template.matchAll(VARIABLE_PATTERN)].every((match) =>
    TITLE_TEMPLATE_VARIABLES.some((name) => name === match[1]),
  );
}

export const TitleTemplateSchema = z
  .string()
  .trim()
  .min(1, 'Enter a title template.')
  .max(120)
  .refine(usesKnownVariablesOnly, {
    message: 'Use only {title}, {siteName} and {tagline} in braces.',
  });

/** Fills a template. Spaces left by an empty value are folded, and the result is trimmed. */
export function fillTitleTemplate(
  template: string,
  values: Readonly<Record<TitleTemplateVariable, string>>,
): string {
  const filled = template.replace(VARIABLE_PATTERN, (whole, name: string) => {
    const value = TITLE_TEMPLATE_VARIABLES.find((variable) => variable === name);
    return value === undefined ? whole : values[value].trim();
  });
  return filled.replace(/\s+/g, ' ').trim();
}
