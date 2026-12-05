import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { JSX, ReactNode } from 'react';

import { bricolage, jetbrainsMono } from '@/lib/fonts';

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

  return (
    <html lang="en" className={`${bricolage.variable} ${jetbrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
