'use client';

import {
  useId,
  useRef,
  useState,
  type JSX,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  Input,
} from '@zappyo/ui';

import { actionErrorMessage } from './toast-store';

type ConfirmDialogProps = {
  /** The question: "Hide 'Car Racing'?" */
  title: string;
  /** What will happen, in plain words: "It will disappear from the website right away." */
  description: string;
  /** Names the action, never "OK": "Hide game". */
  confirmLabel: string;
  /** `danger` for anything hard to undo (conventions.md section 4). */
  tone?: 'default' | 'danger';
  /**
   * For high-impact actions (permanent delete, merge, emergency ad stop): the item name or word the admin
   * must type before the confirm button works.
   */
  typedConfirmation?: string;
  /** Fields the action needs, above the typed confirmation: the category that receives the games. */
  children?: ReactNode;
  /** Keeps the confirm button off until those fields are filled in, or while the action is not allowed. */
  confirmDisabled?: boolean;
  /**
   * Runs the action. The dialog stays open with a busy button until it ends; it closes on success and shows
   * the reason on failure, so the admin can try again or cancel.
   */
  onConfirm: () => Promise<void> | void;
  /** The button that opens the dialog. Focus returns to it on close. */
  trigger?: ReactElement;
  /** Controlled use, for a dialog opened from a row menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Controlled use: where focus goes on close (the menu button, for example). */
  returnFocusTo?: RefObject<HTMLElement | null>;
  /** Where focus goes instead when that element is gone: its row was deleted by the action. */
  fallbackFocusTo?: RefObject<HTMLElement | null>;
};

/**
 * The one confirm dialog of the panel (kyp/adminpanel/conventions.md section 4, ui-ux.md section 8): the
 * question, what happens, Cancel and the named action. Optional fields the action needs, and typed
 * confirmation.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone = 'default',
  typedConfirmation,
  children,
  confirmDisabled = false,
  onConfirm,
  trigger,
  open: controlledOpen,
  onOpenChange,
  returnFocusTo,
  fallbackFocusTo,
}: ConfirmDialogProps): JSX.Element {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const failureId = useId();
  const typedId = useId();
  const running = useRef(false);

  function setOpen(next: boolean): void {
    if (busy && !next) {
      return;
    }
    if (!next) {
      setTyped('');
      setFailure(null);
    }
    setOwnOpen(next);
    onOpenChange?.(next);
  }

  const typedOk = typedConfirmation === undefined || typed === typedConfirmation;

  async function confirm(): Promise<void> {
    if (!typedOk || confirmDisabled || running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await onConfirm();
      setBusy(false);
      running.current = false;
      setTyped('');
      setOwnOpen(false);
      onOpenChange?.(false);
    } catch (error) {
      setFailure(actionErrorMessage(error));
      setBusy(false);
      running.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger === undefined ? null : <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        title={title}
        description={description}
        showClose={false}
        role="alertdialog"
        className="max-w-110"
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo?.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo?.current;
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          {children}
          {typedConfirmation === undefined ? null : (
            <Field htmlFor={typedId} label={`Type "${typedConfirmation}" to confirm`}>
              <Input
                id={typedId}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setTyped(event.target.value);
                }}
              />
            </Field>
          )}
          {failure === null ? null : (
            <p id={failureId} role="alert" className="text-body-sm text-danger">
              {failure}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="soft" disabled={busy}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant={tone === 'danger' ? 'danger' : 'solid'}
              disabled={!typedOk || confirmDisabled || busy}
              aria-describedby={failure === null ? undefined : failureId}
            >
              {busy ? 'Working…' : confirmLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
