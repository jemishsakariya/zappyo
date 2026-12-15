'use client';

import { Check, Share2 } from 'lucide-react';
import { useEffect, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

/** How long the button says "Link copied" (ui-ux-design-system.md 8, inline confirmation). */
export const LINK_COPIED_MS = 2000;

export type ShareButtonProps = {
  /** The page's title, offered to the share sheet. */
  title: string;
};

function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * Share in the player's action bar. It opens the device's share sheet where the browser has one (the Web
 * Share API, mostly phones), and otherwise copies the page's address and says "Link copied" on the button
 * for a moment. Closing the share sheet is not an error.
 */
export function ShareButton({ title }: ShareButtonProps): JSX.Element {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setIsCopied(false);
    }, LINK_COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isCopied]);

  const copy = async (url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
    } catch {
      // The browser refused the clipboard (no permission, or not a secure page): the address bar still
      // holds the link, so there is nothing more to do.
    }
  };

  const share = async (): Promise<void> => {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
      } catch (error) {
        if (!isCancelled(error)) {
          await copy(url);
        }
      }
      return;
    }
    await copy(url);
  };

  return (
    <Button
      size="action"
      onClick={() => {
        void share();
      }}
    >
      {isCopied ? (
        <Check aria-hidden="true" className="size-4" />
      ) : (
        <Share2 aria-hidden="true" className="size-4" />
      )}
      <span aria-live="polite">{isCopied ? 'Link copied' : 'Share'}</span>
    </Button>
  );
}
