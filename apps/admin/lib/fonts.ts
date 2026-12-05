import localFont from 'next/font/local';

/*
 * The two font families of the site (ui-ux-design-system.md section 4). The files come from the
 * @fontsource-variable npm packages and are served by our own server, so no page ever asks a
 * third-party font host. next/font adds `font-display: swap` and a size-adjusted fallback face, so the
 * page does not jump when the real font arrives.
 */

/** Bricolage Grotesque, variable weight 400–800: all UI and content text. */
export const bricolage = localFont({
  src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
  weight: '400 800',
  style: 'normal',
  display: 'swap',
  variable: '--font-bricolage',
  fallback: ['system-ui', 'sans-serif'],
});

/** JetBrains Mono, weights 400 and 500: small labels, counts and key caps. */
export const jetbrainsMono = localFont({
  src: '../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains',
  fallback: ['monospace'],
});
