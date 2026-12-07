'use client';

import { useMemo, useSyncExternalStore, type JSX } from 'react';

import { cn } from '@zappyo/ui';

import { usePanelConfig } from '@/components/providers/panel-config';

import { sanitizeRichText } from './sanitize-rich-text';

const noChange = (): (() => void) => () => undefined;

/** `false` while rendering on the server, `true` in the browser: cleaning needs the browser's DOM. */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );
}

/**
 * The one place the panel shows rich text (kyp/adminpanel/security.md section 7): the HTML from the API,
 * cleaned once more in the browser with the shared rules. Nothing is shown before that, so the server's
 * first render holds no rich text at all.
 */
export function RichTextViewer({
  html,
  className,
}: {
  html: string;
  className?: string | undefined;
}): JSX.Element {
  const { mediaBaseUrl } = usePanelConfig();
  const inBrowser = useInBrowser();
  const clean = useMemo(
    () => (inBrowser ? sanitizeRichText(html, { mediaBaseUrl }) : ''),
    [html, inBrowser, mediaBaseUrl],
  );
  return (
    // The only rich-text HTML in the panel, cleaned just above (eslint allows this file alone).
    <div className={cn('rich-text', className)} dangerouslySetInnerHTML={{ __html: clean }} />
  );
}
