import type { Metadata } from 'next';
import type { JSX, ReactNode } from 'react';

import { ToastProvider } from '@zappyo/ui';

import { ThemeScript } from '@/features/theme';
import { bricolage, jetbrainsMono } from '@/lib/fonts';

import '@/styles/globals.css';

export const metadata: Metadata = {
  title: { default: 'Zappyo Admin', template: '%s · Zappyo Admin' },
};

type RootLayoutProps = {
  children: ReactNode;
};

/** The root of every admin screen: `<html>` with the font variables, the theme script and the providers. */
export default function RootLayout({ children }: RootLayoutProps): JSX.Element {
  // The server sends dark; the theme script swaps in the saved choice or the system setting before first
  // paint, which is why React must not warn that `data-theme` changed before hydration.
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${bricolage.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
