import type { PublicCategory } from '@zappyo/validation';
import type { BreadcrumbItem } from '@zappyo/ui';

import { routes } from '@/lib/routes';

/** The most tag pills a category page shows under its banner. */
export const CATEGORY_TAG_PILLS = 8;

/** A category page's title: "{Name} Games". */
export function categoryTitle(name: string): string {
  return `${name} Games`;
}

/** The banner's line under the title (prototype-reference.md section 3). */
export function categoryTagline(name: string): string {
  return `Play free ${name.toLowerCase()} games online in your browser.`;
}

/** Home, the parents (top first) as links, then the category as plain text. */
export function categoryBreadcrumb(
  category: Pick<PublicCategory, 'name' | 'ancestors'>,
): BreadcrumbItem[] {
  return [
    { label: 'Home', href: routes.home() },
    ...category.ancestors.map((parent) => ({
      label: parent.name,
      href: routes.category(parent.slug),
    })),
    { label: category.name },
  ];
}

/** Whether rich text has words to show: tags and white space alone do not count. */
export function hasRichText(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').trim() !== '';
}
