'use client';

import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import type { MediaAssetSummary } from '@zappyo/validation';
import { useEffect, useRef, useState, type JSX } from 'react';

import { cn } from '@zappyo/ui';

import { MediaPickerDialog } from '@/components/pickers/media-picker';
import { usePanelConfig } from '@/components/providers/panel-config';

import { LinkDialog } from './link-dialog';
import { richTextExtensions } from './rich-text-extensions';
import { RichTextEditorSkeleton } from './rich-text-skeleton';
import { RichTextToolbar } from './rich-text-toolbar';

/*
 * The TipTap editor behind `RichTextField` (kyp/adminpanel/ui-ux.md section 5). It is loaded lazily, so
 * forms without rich text do not download it. The value is HTML made of the shared allowlist; the server
 * sanitises it again before it is saved (kyp/backend/security.md section 1).
 */

export type RichTextEditorProps = {
  /** The HTML; '' when empty. */
  value: string;
  onChange: (html: string) => void;
  onBlur?: (() => void) | undefined;
  /** The id of the field's label, read as the editor's name. */
  labelId: string;
  /** The field's label text, for the toolbar's name. */
  label: string;
  ariaDescribedBy?: string | undefined;
  invalid?: boolean | undefined;
  required?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Offer tables (the content type allows them). */
  tables?: boolean | undefined;
  /** Offer links to games and categories chosen by name in the link dialog (blog posts). */
  internalLinks?: boolean | undefined;
};

type Accessibility = {
  labelId: string;
  ariaDescribedBy: string | undefined;
  invalid: boolean;
  required: boolean;
  readOnly: boolean;
};

/** The attributes of the editable element: a named multi-line text box with the field's state. */
function editorAttributes({
  labelId,
  ariaDescribedBy,
  invalid,
  required,
  readOnly,
}: Accessibility): Record<string, string> {
  return {
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-labelledby': labelId,
    ...(ariaDescribedBy === undefined ? {} : { 'aria-describedby': ariaDescribedBy }),
    ...(invalid ? { 'aria-invalid': 'true' } : {}),
    ...(required ? { 'aria-required': 'true' } : {}),
    ...(readOnly ? { 'aria-readonly': 'true' } : {}),
    class: 'rich-text min-h-40 px-4 py-3 outline-none',
  };
}

/**
 * The editor's HTML without the empty paragraphs at the end: '' for an empty document. The editor keeps an
 * empty paragraph after a heading, list, image or table so the admin can type below it; the page should
 * not show it.
 */
export function editorValue(editor: Editor): string {
  return editor.getHTML().replace(/(?:<p><\/p>)+$/, '');
}

export function RichTextEditor({
  value,
  onChange,
  onBlur,
  labelId,
  label,
  ariaDescribedBy,
  invalid = false,
  required = false,
  readOnly = false,
  tables = false,
  internalLinks = false,
}: RichTextEditorProps): JSX.Element {
  const [linkOpen, setLinkOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const linkButton = useRef<HTMLElement | null>(null);
  const imageButton = useRef<HTMLElement | null>(null);
  // The latest callbacks, so the editor is made once.
  const callbacks = useRef({ onChange, onBlur });
  useEffect(() => {
    callbacks.current = { onChange, onBlur };
  }, [onChange, onBlur]);

  const frame = useRef<HTMLDivElement | null>(null);
  // Tab moves between list items and table cells, so Escape is the way from the text to the toolbar (and on
  // with Shift+Tab): no keyboard trap.
  const keysId = `${labelId}-keys`;
  const describedIds = [ariaDescribedBy, readOnly ? undefined : keysId].filter(
    (id) => id !== undefined,
  );
  const describedBy = describedIds.length === 0 ? undefined : describedIds.join(' ');

  const { mediaBaseUrl } = usePanelConfig();
  const editor = useEditor({
    extensions: richTextExtensions({ tables, mediaBaseUrl }),
    content: value,
    editable: !readOnly,
    // The admin CSP gives styles a nonce: TipTap's own <style> would be refused. globals.css has the rules.
    injectCSS: false,
    // Rendered only in the browser (next/dynamic with ssr: false), but say so for React 19.
    immediatelyRender: false,
    editorProps: {
      attributes: editorAttributes({
        labelId,
        ariaDescribedBy: describedBy,
        invalid,
        required,
        readOnly,
      }),
      handleKeyDown: (_view, event) => {
        if (event.key !== 'Escape') {
          return false;
        }
        const button = frame.current?.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]');
        button?.focus();
        return button !== undefined && button !== null;
      },
    },
    onUpdate: ({ editor: current }) => {
      callbacks.current.onChange(editorValue(current));
    },
    onBlur: () => {
      callbacks.current.onBlur?.();
    },
  });

  // The form changed the value (a reset, or a reload after saving): show it without a change event.
  useEffect(() => {
    if (editor !== null && value !== editorValue(editor)) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  // The accessibility attributes follow the field's error and hint.
  useEffect(() => {
    if (editor === null) {
      return;
    }
    if (editor.isEditable === readOnly) {
      // `false`: not a change of the text, so no update event.
      editor.setEditable(!readOnly, false);
    }
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        attributes: editorAttributes({
          labelId,
          ariaDescribedBy: describedBy,
          invalid,
          required,
          readOnly,
        }),
      },
    });
  }, [editor, labelId, describedBy, invalid, required, readOnly]);

  if (editor === null) {
    return <RichTextEditorSkeleton />;
  }

  const currentHref = editor.isActive('link')
    ? String(editor.getAttributes('link').href ?? '')
    : '';

  return (
    <div
      ref={frame}
      className={cn(
        // The text has no outline of its own: the frame draws the panel's focus ring around toolbar and text.
        'rounded-xl border bg-surf has-[[contenteditable]:focus-visible]:border-acc has-[[contenteditable]:focus-visible]:outline-2 has-[[contenteditable]:focus-visible]:outline-offset-2 has-[[contenteditable]:focus-visible]:outline-acc',
        invalid ? 'border-danger' : 'border-line',
      )}
    >
      {readOnly ? null : (
        <RichTextToolbar
          editor={editor}
          fieldLabel={label}
          tables={tables}
          onLink={(button) => {
            linkButton.current = button;
            setLinkOpen(true);
          }}
          onImage={(button) => {
            imageButton.current = button;
            setImageOpen(true);
          }}
        />
      )}
      <EditorContent editor={editor} />
      {readOnly ? null : (
        <p id={keysId} className="sr-only">
          Press Escape to move to the formatting toolbar.
        </p>
      )}
      {/* The dialogs change the text where the cursor was, then focus goes back to their toolbar button. */}
      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        initialHref={currentHref}
        returnFocusTo={linkButton}
        internalLinks={internalLinks}
        onSave={(href, text) => {
          // A game or category chosen with nothing selected: its name becomes the link's text.
          if (text !== undefined && editor.state.selection.empty && !editor.isActive('link')) {
            editor
              .chain()
              .insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })
              .run();
            return;
          }
          editor.chain().extendMarkRange('link').setLink({ href }).run();
        }}
        onRemove={
          currentHref === ''
            ? undefined
            : () => {
                editor.chain().extendMarkRange('link').unsetLink().run();
              }
        }
      />
      <MediaPickerDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        title="Insert an image"
        kind="IMAGE"
        returnFocusTo={imageButton}
        onPick={(asset: MediaAssetSummary) => {
          if (asset.url === null) {
            return;
          }
          editor
            .chain()
            .setImage({
              src: asset.url,
              alt: asset.altText,
              ...(asset.width === null ? {} : { width: asset.width }),
              ...(asset.height === null ? {} : { height: asset.height }),
            })
            .run();
        }}
      />
    </div>
  );
}
