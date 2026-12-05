/**
 * WCAG contrast of colours written as `oklch(L C H)` (tests only). OKLCH → OKLab → linear sRGB (clipped to
 * the sRGB gamut, as a browser shows it) → relative luminance → contrast ratio.
 */

export interface Oklch {
  lightness: number;
  chroma: number;
  hue: number;
}

export const WHITE: Oklch = { lightness: 1, chroma: 0, hue: 0 };

/** `oklch(0.43 0.22 297)` → its numbers. Throws on anything else. */
export function parseOklch(text: string): Oklch {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(text.trim());
  if (match === null) {
    throw new Error(`Not a plain oklch() colour: ${text}`);
  }
  return { lightness: Number(match[1]), chroma: Number(match[2]), hue: Number(match[3]) };
}

function linearSrgb({ lightness, chroma, hue }: Oklch): [number, number, number] {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (value: number): number => Math.min(1, Math.max(0, value));
  return [
    clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function luminance(color: Oklch): number {
  const [red, green, blue] = linearSrgb(color);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first: Oklch, second: Oklch): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}
