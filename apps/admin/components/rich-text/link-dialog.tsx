'use client';

import { parseRichTextLink } from '@zappyo/validation';
import { useId, useState, type FormEvent, type JSX, type RefObject } from 'react';

import { Button, Dialog, DialogClose, DialogContent, Field, Input, errorId } from '@zappyo/ui';

import { InternalLinkPicker } from '@/components/pickers/internal-link-picker';

/*
 * The link dialog of the rich-text editor. It accepts what the server keeps (rich-text-rules.ts): a web
 * address (`https://…`, `http://…`), an email link (`mailto:…`) or a path on our site (`/games/…`).
 * Anything else, such as `javascript:`, `data:` or `ftp:`, is refused here with a message. Where the content
 * type offers it, the internal link picker fills the address with a game's or category's path instead.
 */

export const LINK_ERROR =
  'Enter a web address (https://…), an email link (mailto:…) or a path on this site (/…).';

export type LinkDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The address of the link under the cursor, or '' for a new link. */
  initialHref: string;
  /**
   * Called with the cleaned address, and the chosen game's or category's name when the address came from
   * the internal link picker (the text of the link when nothing is selected).
   */
  onSave: (href: string, text?: string) => void;
  /** Shown when the selection already has a link. */
  onRemove?: (() => void) | undefined;
  /** Where focus goes on close: the toolbar's Link button. */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
  /** Offer the internal link picker: links to published games and visible categories. */
  internalLinks?: boolean | undefined;
};

function LinkForm({
  initialHref,
  onSave,
  onRemove,
  internalLinks,
}: Pick<LinkDialogProps, 'initialHref' | 'onSave' | 'onRemove' | 'internalLinks'>): JSX.Element {
  const id = useId();
  const [href, setHref] = useState(initialHref);
  // The name of the game or category whose path is in the address; gone once the address is typed.
  const [chosenText, setChosenText] = useState<string | undefined>(undefined);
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
    onSave(link.href, chosenText);
  }

  return (
    <div className="flex flex-col gap-5">
      {internalLinks === true ? (
        <InternalLinkPicker
          onChoose={(chosen) => {
            setHref(chosen.href);
            setChosenText(chosen.text);
            setError(undefined);
          }}
        />
      ) : null}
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
              setChosenText(undefined);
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
    </div>
  );
}

export function LinkDialog({
  open,
  onOpenChange,
  initialHref,
  onSave,
  onRemove,
  returnFocusTo,
  internalLinks,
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
          internalLinks={internalLinks}
          onSave={(href, text) => {
            onSave(href, text);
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
