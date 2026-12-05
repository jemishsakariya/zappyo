import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { JSX, ReactNode } from 'react';

import { StyleNonce } from '@zappyo/ui';

import { loadDefaultTheme, ThemeScript } from '@/features/theme';
import { bricolage, jetbrainsMono } from '@/lib/fonts';
import { NONCE_HEADER } from '@/lib/security-headers';

import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Zappyo',
};

type RootLayoutProps = {
  children: ReactNode;
};

/** The root of every page: `<html>` with the font variables, and `<body>`. */
export default async function RootLayout({ children }: RootLayoutProps): Promise<JSX.Element> {
  // Pages render per request and read their API data from the tagged data cache (FE-0012). This also
  // keeps `next build` from calling the API.
  await connection();
  const defaultTheme = await loadDefaultTheme();
  // Set by proxy.ts for every page; Next.js puts the same nonce on its own scripts.
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  // The server sends the site default; the theme script swaps in a saved choice before first paint, which
  // is why React must not warn that `data-theme` changed before hydration.
  return (
    <html
      lang="en"
      data-theme={defaultTheme}
      className={`${bricolage.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript nonce={nonce} />
      </head>
      <body>
        <StyleNonce nonce={nonce} />
        {children}
      </body>
    </html>
  );
}
