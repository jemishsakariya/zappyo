'use client';

import { parseRichTextLink } from '@zappyo/validation';
import { useId, useState, type FormEvent, type JSX, type RefObject } from 'react';

import { Button, Dialog, DialogClose, DialogContent, Field, Input, errorId } from '@zappyo/ui';

/*
 * The link dialog of the rich-text editor. It accepts what the server keeps (rich-text-rules.ts): a web
 * address (`https://…`, `http://…`), an email link (`mailto:…`) or a path on our site (`/games/…`).
 * Anything else, such as `javascript:`, `data:` or `ftp:`, is refused here with a message.
 */

export const LINK_ERROR =
  'Enter a web address (https://…), an email link (mailto:…) or a path on this site (/…).';

export type LinkDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The address of the link under the cursor, or '' for a new link. */
  initialHref: string;
  /** Called with the cleaned address. */
  onSave: (href: string) => void;
  /** Shown when the selection already has a link. */
  onRemove?: (() => void) | undefined;
  /** Where focus goes on close: the toolbar's Link button. */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
};

function LinkForm({
  initialHref,
  onSave,
  onRemove,
}: Pick<LinkDialogProps, 'initialHref' | 'onSave' | 'onRemove'>): JSX.Element {
  const id = useId();
  const [href, setHref] = useState(initialHref);
  const [error, setError] = useState<string | undefined>(undefined);

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    // The editor is inside the page's form: keep this submit from reaching it.
    event.stopPropagation();
    const link = parseRichTextLink(href);
    if (link === null) {
      setError(LINK_ERROR);
      return;
    }
    onSave(link.href);
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <Field htmlFor={id} label="Address" {...(error === undefined ? {} : { error })}>
        <Input
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={href}
          placeholder="https://"
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId(id)}
          onChange={(event) => {
            setHref(event.target.value);
            setError(undefined);
          }}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        {onRemove === undefined ? null : (
          <Button type="button" variant="soft" className="mr-auto" onClick={onRemove}>
            Remove link
          </Button>
        )}
        <DialogClose asChild>
          <Button type="button" variant="soft">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" variant="accent">
          Save link
        </Button>
      </div>
    </form>
  );
}

export function LinkDialog({
  open,
  onOpenChange,
  initialHref,
  onSave,
  onRemove,
  returnFocusTo,
}: LinkDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={initialHref === '' ? 'Add a link' : 'Edit the link'}
        onCloseAutoFocus={(event) => {
          if (returnFocusTo?.current) {
            event.preventDefault();
            returnFocusTo.current.focus();
          }
        }}
      >
        {/* Mounted only while open: each opening starts from the link under the cursor. */}
        <LinkForm
          initialHref={initialHref}
          onSave={(href) => {
            onSave(href);
            onOpenChange(false);
          }}
          onRemove={
            onRemove === undefined
              ? undefined
              : () => {
                  onRemove();
                  onOpenChange(false);
                }
          }
        />
      </DialogContent>
    </Dialog>
  );
}
