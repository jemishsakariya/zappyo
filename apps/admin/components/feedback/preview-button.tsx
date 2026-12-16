'use client';

import { Eye } from 'lucide-react';
import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { openPendingTab } from '@/lib/open-tab';

import { toast } from './toast-store';

/**
 * Opens the website's preview of a page or post in a new tab (P4-AD-09, P4-AD-12). The tab is opened at
 * the click, before the preview address (with its fresh 15-minute token) arrives, so the browser does not
 * block it as a pop-up.
 */
export function PreviewButton({
  disabled,
  previewUrl,
}: {
  disabled: boolean;
  /** Asks the API for a token and gives the full preview address. */
  previewUrl: () => Promise<string>;
}): JSX.Element {
  const [opening, setOpening] = useState(false);

  async function open(): Promise<void> {
    const tab = openPendingTab();
    setOpening(true);
    try {
      const url = await previewUrl();
      if (tab === null) {
        toast.error(null, 'The browser blocked the preview tab. Allow pop-ups for this panel.');
        return;
      }
      tab.go(url);
    } catch (error) {
      tab?.close();
      toast.error(error, 'The preview could not be opened.');
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button
      variant="soft"
      disabled={disabled || opening}
      onClick={() => void open()}
      aria-label="Preview (opens in a new tab)"
    >
      <Eye aria-hidden="true" />
      {opening ? 'Opening…' : 'Preview'}
    </Button>
  );
}
