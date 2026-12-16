/**
 * Artwork for the demo games (P3-PL-03), drawn here rather than taken from anywhere: a gradient in the
 * game's colour with a few soft shapes placed by a fixed number generator, so each game has its own
 * picture and every run draws the same one. Drawn as SVG and turned into a PNG with sharp, the way an
 * admin would upload a PNG; the worker then makes the website's WebP and AVIF variants. No text is drawn,
 * so no font is needed.
 */
import sharp from 'sharp';

import { numbersFrom } from './demo-catalog.js';

/** The sizes kyp/adminpanel/game-management-flow.md asks admins for. */
export const DEMO_ART_SIZES = {
  ICON: { width: 512, height: 512 },
  THUMBNAIL: { width: 800, height: 600 },
} as const;

export type DemoArtRole = keyof typeof DEMO_ART_SIZES;

/** The SVG of one picture. `seed` picks the shapes; `hue` the colours. */
export function demoArtSvg(role: DemoArtRole, hue: number, seed: number): string {
  const { width, height } = DEMO_ART_SIZES[role];
  const next = numbersFrom(seed * 7 + (role === 'ICON' ? 1 : 2));
  const shapes: string[] = [];
  for (let index = 0; index < 7; index += 1) {
    const x = Math.round(next() * width);
    const y = Math.round(next() * height);
    const size = Math.round((0.08 + next() * 0.22) * Math.min(width, height));
    const shade = Math.round((hue + 30 + next() * 120) % 360);
    const opacity = (0.35 + next() * 0.45).toFixed(2);
    shapes.push(
      index % 2 === 0
        ? `<circle cx="${String(x)}" cy="${String(y)}" r="${String(size)}" fill="hsl(${String(shade)} 85% 62%)" fill-opacity="${opacity}"/>`
        : `<rect x="${String(x - size)}" y="${String(y - size)}" width="${String(size * 2)}" height="${String(size * 2)}" rx="${String(Math.round(size / 3))}" transform="rotate(${String(Math.round(next() * 90))} ${String(x)} ${String(y)})" fill="hsl(${String(shade)} 70% 70%)" fill-opacity="${opacity}"/>`,
    );
  }
  const centre = Math.round(Math.min(width, height) * 0.22);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}">`,
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
    `<stop offset="0" stop-color="hsl(${String(hue)} 75% 45%)"/>`,
    `<stop offset="1" stop-color="hsl(${String((hue + 50) % 360)} 80% 25%)"/>`,
    '</linearGradient></defs>',
    `<rect width="${String(width)}" height="${String(height)}" fill="url(#g)"/>`,
    ...shapes,
    `<circle cx="${String(width / 2)}" cy="${String(height / 2)}" r="${String(centre)}" fill="#fff" fill-opacity="0.9"/>`,
    `<circle cx="${String(width / 2)}" cy="${String(height / 2)}" r="${String(Math.round(centre * 0.55))}" fill="hsl(${String(hue)} 75% 50%)"/>`,
    '</svg>',
  ].join('');
}

/** The picture as a PNG file. */
export async function drawDemoArt(role: DemoArtRole, hue: number, seed: number): Promise<Buffer> {
  return sharp(Buffer.from(demoArtSvg(role, hue, seed)))
    .png()
    .toBuffer();
}
