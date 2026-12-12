'use client';

import { createContext, use, type JSX, type ReactNode } from 'react';

/** Settings of this panel that client components need, read from the environment on the server. */
export type PanelConfig = {
  /** Where media files are served from (`STORAGE_MEDIA_PUBLIC_BASE_URL`): rich-text images must be under it. */
  mediaBaseUrl: string;
  /** The website's origin (`WEB_ORIGIN`), for "View on site". */
  webOrigin: string;
};

const PanelConfigContext = createContext<PanelConfig | null>(null);

/** Set once by the panel layout. Holds only public addresses, never a secret. */
export function PanelConfigProvider({
  config,
  children,
}: {
  config: PanelConfig;
  children: ReactNode;
}): JSX.Element {
  return <PanelConfigContext value={config}>{children}</PanelConfigContext>;
}

export function usePanelConfig(): PanelConfig {
  const config = use(PanelConfigContext);
  if (config === null) {
    throw new Error('usePanelConfig must be used inside PanelConfigProvider (the panel layout).');
  }
  return config;
}
