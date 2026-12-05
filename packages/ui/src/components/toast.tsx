'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { JSX, ReactNode } from 'react';

/** How long a toast stays on screen (ui-ux-design-system.md 8). */
export const TOAST_DURATION_MS = 4000;

type Toast = { id: number; message: string };

type ToastContextValue = {
  /** Shows a short confirmation such as "Link copied". Not for errors that need action. */
  showToast: (message: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export type ToastProviderProps = {
  children: ReactNode;
};

/**
 * Holds the toasts and draws them bottom-centre on phones and bottom-right on larger screens. The region
 * is always in the page with `aria-live="polite"`, so screen readers announce each new toast without
 * interrupting.
 */
export function ToastProvider({ children }: ToastProviderProps): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    timers.current.delete(id);
  }, []);

  const showToast = useCallback(
    (message: string) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((current) => [...current, { id, message }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), TOAST_DURATION_MS),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) {
        clearTimeout(timer);
      }
    };
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-60 flex flex-col items-center gap-2 tablet:right-6 tablet:bottom-6 tablet:left-auto tablet:items-end"
      >
        {toasts.map((toast) => (
          <p
            key={toast.id}
            className="rounded-md bg-ink px-4 py-3 text-body-sm font-semibold text-bg"
          >
            {toast.message}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}

/** The `showToast` function of the nearest ToastProvider. */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context === null) {
    throw new Error('useToast must be used inside a ToastProvider.');
  }
  return context;
}
