'use client';

import { X } from 'lucide-react';
import { useState, useSyncExternalStore, type JSX } from 'react';

import { IconButton } from '@zappyo/ui';

import {
  currentToasts,
  serverToasts,
  subscribeToToasts,
  toast,
  type ToastItem,
} from './toast-store';

const TOAST_CLASS =
  'pointer-events-auto flex w-full max-w-90 items-start gap-3 rounded-md px-4 py-3 text-body-sm shadow-lg';

function SuccessToast({ item }: { item: Extract<ToastItem, { kind: 'success' }> }): JSX.Element {
  return (
    <div className={`${TOAST_CLASS} bg-ink font-semibold text-bg`}>
      <p className="flex-1 py-1">{item.message}</p>
      {item.action === null ? null : (
        <button
          type="button"
          className="cursor-pointer rounded-sm px-2 py-1 font-bold text-bg underline underline-offset-2"
          onClick={() => {
            item.action?.onAction();
            toast.dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
    </div>
  );
}

function ErrorToast({ item }: { item: Extract<ToastItem, { kind: 'error' }> }): JSX.Element {
  const [showDetails, setShowDetails] = useState(false);
  return (
    <div className={`${TOAST_CLASS} border border-danger bg-surf text-ink`}>
      <div className="flex flex-1 flex-col gap-1 py-1">
        <p className="font-semibold">{item.message}</p>
        {item.requestId === null ? null : (
          <>
            <button
              type="button"
              aria-expanded={showDetails}
              className="cursor-pointer self-start text-meta text-mute underline underline-offset-2"
              onClick={() => {
                setShowDetails((shown) => !shown);
              }}
            >
              Details
            </button>
            {showDetails ? (
              <p className="text-meta text-mute">
                Request id: <span className="font-mono select-all">{item.requestId}</span>
              </p>
            ) : null}
          </>
        )}
      </div>
      <IconButton
        aria-label="Close"
        className="size-8"
        onClick={() => {
          toast.dismiss(item.id);
        }}
      >
        <X />
      </IconButton>
    </div>
  );
}

/**
 * Draws the toasts bottom-right (bottom-centre on phones). Success toasts sit in a polite live region;
 * errors in an alert region, so a screen reader announces them at once. Both regions are always in the
 * page, which live regions need to work.
 */
export function Toaster(): JSX.Element {
  const toasts = useSyncExternalStore(subscribeToToasts, currentToasts, serverToasts);
  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-60 flex flex-col items-center gap-2 md:right-6 md:bottom-6 md:left-auto md:items-end"
    >
      <div role="alert" className="flex w-full flex-col items-center gap-2 md:items-end">
        {toasts.map((item) =>
          item.kind === 'error' ? <ErrorToast key={item.id} item={item} /> : null,
        )}
      </div>
      <div role="status" className="flex w-full flex-col items-center gap-2 md:items-end">
        {toasts.map((item) =>
          item.kind === 'success' ? <SuccessToast key={item.id} item={item} /> : null,
        )}
      </div>
    </section>
  );
}
