/**
 * A new browser tab opened at a click and sent to its address once that address is known (a preview link
 * that needs a token first). Opening it at the click keeps the browser from blocking it as a pop-up.
 */
export type PendingTab = {
  /** Sends the tab to `url`, cut off from this page (`opener` is cleared). */
  go: (url: string) => void;
  close: () => void;
};

/** Opens an empty tab now; `null` when the browser blocked it. */
export function openPendingTab(): PendingTab | null {
  const tab = window.open('', '_blank');
  if (tab === null) {
    return null;
  }
  return {
    go: (url) => {
      tab.opener = null;
      tab.location.href = url;
    },
    close: () => {
      tab.close();
    },
  };
}
