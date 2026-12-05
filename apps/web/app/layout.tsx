import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { JSX, ReactNode } from 'react';

import { StyleNonce, ToastProvider } from '@zappyo/ui';

import { DEFAULT_NAVIGATION, loadBrand, SidebarScript, SiteShell } from '@/features/navigation';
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

/** The root of every page: `<html>` with the font variables, the scripts that run before paint, and the shell. */
export default async function RootLayout({ children }: RootLayoutProps): Promise<JSX.Element> {
  // Pages render per request and read their API data from the tagged data cache (FE-0012). This also
  // keeps `next build` from calling the API.
  await connection();
  const [defaultTheme, brand] = await Promise.all([loadDefaultTheme(), loadBrand()]);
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
        <SidebarScript nonce={nonce} />
      </head>
      <body>
        <StyleNonce nonce={nonce} />
        <ToastProvider>
          {/* The menus are fixed until the navigation resource exists (backend Phase 4). Player
              registration, which shows "Log in", arrives in Phase 3. */}
          <SiteShell brand={brand} navigation={DEFAULT_NAVIGATION} registrationEnabled={false}>
            {children}
          </SiteShell>
        </ToastProvider>
      </body>
    </html>
  );
}
