import type { Metadata } from 'next';
import type { JSX, ReactNode } from 'react';

import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Zappyo',
};

type RootLayoutProps = {
  children: ReactNode;
};

/** The root of every page: `<html>` and `<body>`. */
export default function RootLayout({ children }: RootLayoutProps): JSX.Element {
  return (
    <html lang="en">
      <body className="bg-bg text-ink">{children}</body>
    </html>
  );
}
