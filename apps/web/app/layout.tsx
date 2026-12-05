import type { Metadata } from 'next';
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
export default function RootLayout({ children }: RootLayoutProps): JSX.Element {
  return (
    <html lang="en" className={`${bricolage.variable} ${jetbrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
