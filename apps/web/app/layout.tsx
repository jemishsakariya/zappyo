import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { JSX, ReactNode } from 'react';

import { StyleNonce, ToastProvider } from '@zappyo/ui';

import {
  DEFAULT_NAVIGATION,
  loadBrand,
  loadSidebarCategories,
  SidebarScript,
  SiteShell,
} from '@/features/navigation';
import {
  buildSiteMetadata,
  JsonLd,
  loadSiteSeo,
  organizationJsonLd,
  webSiteJsonLd,
} from '@/features/seo';
import { loadDefaultTheme, ThemeScript } from '@/features/theme';
import { accountsOpen } from '@/lib/accounts';
import { bricolage, jetbrainsMono } from '@/lib/fonts';
import { requestNonce } from '@/lib/request-nonce';

import '@/styles/globals.css';

/**
 * The defaults every page starts from (`buildSiteMetadata`): the canonical origin as the base address, the
 * verification codes, the icons and manifest, and the robots rule. Only production allows indexing
 * (`WEB_ALLOW_INDEXING`); every other environment tells search engines `noindex, nofollow` on every page.
 * Each page sets its own title, description, canonical and sharing tags through `features/seo`.
 */
export async function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata((await loadSiteSeo()).siteMetadata);
}

type RootLayoutProps = {
  children: ReactNode;
};

/** The root of every page: `<html>` with the font variables, the scripts that run before paint, and the shell. */
export default async function RootLayout({ children }: RootLayoutProps): Promise<JSX.Element> {
  // Pages render per request and read their API data from the tagged data cache (FE-0012). This also
  // keeps `next build` from calling the API.
  await connection();
  const [defaultTheme, brand, sidebarCategories, registrationEnabled, { siteFacts }, nonce] =
    await Promise.all([
      loadDefaultTheme(),
      loadBrand(),
      loadSidebarCategories(),
      accountsOpen(),
      loadSiteSeo(),
      requestNonce(),
    ]);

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
        <JsonLd nodes={[organizationJsonLd(siteFacts), webSiteJsonLd(siteFacts)]} nonce={nonce} />
        <ToastProvider>
          {/* The menus are fixed until the navigation resource exists (backend Phase 4); the sidebar's
              categories come from the API. "Log in" shows only while player accounts are open. */}
          <SiteShell
            brand={brand}
            navigation={{ ...DEFAULT_NAVIGATION, categories: sidebarCategories }}
            registrationEnabled={registrationEnabled}
          >
            {children}
          </SiteShell>
        </ToastProvider>
      </body>
    </html>
  );
}
