import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { JSX, ReactNode } from 'react';

import { StyleNonce } from '@zappyo/ui';

import { ErrorMonitoring } from '@/components/providers/error-monitoring';
import { QueryProvider } from '@/components/providers/query-provider';
import { Toaster } from '@/components/feedback/toaster';
import { SidebarScript } from '@/components/layout/sidebar-script';
import { ThemeScript } from '@/features/theme';
import { getEnv } from '@/lib/env';
import { bricolage, jetbrainsMono } from '@/lib/fonts';
import { NONCE_HEADER } from '@/lib/security-headers';

import '@/styles/globals.css';

export const metadata: Metadata = {
  title: { default: 'Zappyo Admin', template: '%s · Zappyo Admin' },
  // Never indexed (security.md section 3); the X-Robots-Tag header says the same on every response.
  robots: { index: false, follow: false, noarchive: true },
};

type RootLayoutProps = {
  children: ReactNode;
};

/**
 * The root of every admin screen: `<html>` with the font variables, the theme and sidebar scripts and the providers.
 * Reading the request headers makes every screen render per request, so each gets its own nonce and
 * Next.js sends `Cache-Control: no-store` on every panel page (security.md section 4).
 */
export default async function RootLayout({ children }: RootLayoutProps): Promise<JSX.Element> {
  // Set by proxy.ts for every page; Next.js puts the same nonce on its own scripts.
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  // The server sends dark; the theme script swaps in the saved choice or the system setting before first
  // paint, which is why React must not warn that `data-theme` changed before hydration.
  // `<body>` has it too: browser extensions (ColorZilla, Grammarly, ...) add attributes to it before React
  // starts. It covers only that element's own attributes; a real mismatch inside the page still warns.
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${bricolage.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript nonce={nonce} />
        <SidebarScript nonce={nonce} />
      </head>
      <body suppressHydrationWarning>
        <StyleNonce nonce={nonce} />
        {/* Browser errors go to the error tracker only while SENTRY_DSN is set (P8-PL-08). */}
        <ErrorMonitoring settings={getEnv().monitoring} />
        <QueryProvider>
          {children}
          <Toaster />
        </QueryProvider>
      </body>
    </html>
  );
}
