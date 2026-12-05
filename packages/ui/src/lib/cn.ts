import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** The type-scale names from theme.css (`text-<name>`). Keep in step with ui-ux-design-system.md 4. */
export const TEXT_STYLES = [
  'display-list',
  'display-hero',
  'display-game',
  'title-intro',
  'title-section',
  'title-empty',
  'title-card',
  'title-small',
  'body-lg',
  'body',
  'body-sm',
  'meta',
  'meta-sm',
  'badge',
  'badge-lg',
] as const;

/**
 * tailwind-merge must know our names: without this it reads `text-meta` as a colour and would drop it
 * when `text-mute` follows, or keep two sizes when it should keep the last one.
 */
const mergeClasses = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...TEXT_STYLES] }],
    },
  },
});

/** Joins class names, drops falsy ones, and lets a later Tailwind class win over an earlier one. */
export function cn(...inputs: ClassValue[]): string {
  return mergeClasses(clsx(inputs));
}
