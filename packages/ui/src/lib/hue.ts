import type { CSSProperties } from 'react';

import { normalizeHue } from '../tokens/category-color.js';

/** A `style` object that also carries the `--hue` custom property. */
export type HueStyle = CSSProperties & { '--hue': number };

/** The `style` that hands a category hue to the `bg-swatch` and `bg-tint` utilities through `--hue`. */
export function hueStyle(hue: number): HueStyle {
  return { '--hue': normalizeHue(hue) };
}
