import { isApiError } from '@/services/api-error';

/*
 * The admin panel's toasts (kyp/adminpanel/ui-ux.md section 12, conventions.md section 6), kept in one
 * small store outside React so a save hook can call `toast.success('Category saved')` without a hook.
 * `<Toaster />` in the root layout draws them.
 */

/** How long a success toast stays. Error toasts stay until closed. */
export const TOAST_DURATION_MS = 5000;
/** At most this many toasts at once; a new one pushes out the oldest. */
export const MAX_TOASTS = 3;

const FALLBACK_ERROR = 'That did not work. Please try again.';

export type ToastAction = {
  /** A short verb, for example "Undo". */
  label: string;
  onAction: () => void;
};

export type ToastItem =
  | { id: number; kind: 'success'; message: string; action: ToastAction | null }
  | { id: number; kind: 'error'; message: string; requestId: string | null };

type Listener = () => void;

let items: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function publish(next: readonly ToastItem[]): void {
  items = next;
  for (const listener of listeners) {
    listener();
  }
}

function dismiss(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  if (items.some((item) => item.id === id)) {
    publish(items.filter((item) => item.id !== id));
  }
}

function add(item: ToastItem): number {
  const kept = items.slice(-(MAX_TOASTS - 1));
  for (const pushedOut of items.slice(0, items.length - kept.length)) {
    dismiss(pushedOut.id);
  }
  publish([...items, item]);
  if (item.kind === 'success') {
    timers.set(
      item.id,
      setTimeout(() => {
        dismiss(item.id);
      }, TOAST_DURATION_MS),
    );
  }
  return item.id;
}

/** The words of a failed action: the API's plain message, or a safe sentence for anything else. */
export function actionErrorMessage(error: unknown, fallback: string = FALLBACK_ERROR): string {
  return isApiError(error) ? error.message : fallback;
}

export const toast = {
  /** "Category saved": short, past tense, names the thing. `action` adds a button such as Undo. */
  success(message: string, options: { action?: ToastAction } = {}): number {
    const id = nextId;
    nextId += 1;
    return add({ id, kind: 'success', message, action: options.action ?? null });
  },
  /**
   * The failure of an action the admin just took, with "Details" showing the request id. Takes the error
   * itself; `fallback` is the sentence for an error that is not from the API.
   */
  error(error: unknown, fallback?: string): number {
    const id = nextId;
    nextId += 1;
    return add({
      id,
      kind: 'error',
      message: actionErrorMessage(error, fallback),
      requestId: isApiError(error) ? error.requestId : null,
    });
  },
  dismiss,
  /** Removes every toast. For tests and sign-out. */
  clear(): void {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
    publish([]);
  },
};

export function subscribeToToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentToasts(): readonly ToastItem[] {
  return items;
}

const NO_TOASTS: readonly ToastItem[] = [];

/** The server renders no toasts. */
export function serverToasts(): readonly ToastItem[] {
  return NO_TOASTS;
}
