'use client';

import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  Heading2,
  Heading3,
  Heading4,
  ImagePlus,
  Italic,
  Link,
  List,
  ListOrdered,
  Table,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { cn } from '@zappyo/ui';

/*
 * The fixed toolbar (kyp/adminpanel/ui-ux.md section 5): one tab stop, then the arrow keys, Home and End
 * move between the buttons (the WAI-ARIA toolbar pattern). Toggle buttons say whether they are on.
 */

type ToolbarButton = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** For toggles: whether the selection already has it. Actions (link, image, table) have none. */
  isActive?: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
};

const FORMAT_BUTTONS: readonly ToolbarButton[] = [
  {
    key: 'h2',
    label: 'Heading 2',
    icon: Heading2,
    isActive: (editor) => editor.isActive('heading', { level: 2 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    key: 'h3',
    label: 'Heading 3',
    icon: Heading3,
    isActive: (editor) => editor.isActive('heading', { level: 3 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    key: 'h4',
    label: 'Heading 4',
    icon: Heading4,
    isActive: (editor) => editor.isActive('heading', { level: 4 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 4 }).run(),
  },
  {
    key: 'bold',
    label: 'Bold',
    icon: Bold,
    isActive: (editor) => editor.isActive('bold'),
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    key: 'italic',
    label: 'Italic',
    icon: Italic,
    isActive: (editor) => editor.isActive('italic'),
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    key: 'bullets',
    label: 'Bulleted list',
    icon: List,
    isActive: (editor) => editor.isActive('bulletList'),
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    key: 'numbers',
    label: 'Numbered list',
    icon: ListOrdered,
    isActive: (editor) => editor.isActive('orderedList'),
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
];

export type RichTextToolbarProps = {
  editor: Editor;
  /** The field's name, so screen readers hear "Formatting, Description". */
  fieldLabel: string;
  tables: boolean;
  onLink: (button: HTMLElement) => void;
  onImage: (button: HTMLElement) => void;
};

export function RichTextToolbar({
  editor,
  fieldLabel,
  tables,
  onLink,
  onImage,
}: RichTextToolbarProps): JSX.Element {
  const buttons: readonly ToolbarButton[] = [
    ...FORMAT_BUTTONS,
    {
      key: 'link',
      label: 'Link',
      icon: Link,
      isActive: (current) => current.isActive('link'),
      run: () => undefined,
    },
    { key: 'image', label: 'Image', icon: ImagePlus, run: () => undefined },
    ...(tables
      ? [
          {
            key: 'table',
            label: 'Table',
            icon: Table,
            run: (current: Editor) =>
              current.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          },
        ]
      : []),
  ];

  // Which toggles are on; re-read on every change of the selection or the document.
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => buttons.map((button) => button.isActive?.(current) ?? null),
  });

  const [focusIndex, setFocusIndex] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function moveFocus(index: number): void {
    const next = (index + buttons.length) % buttons.length;
    setFocusIndex(next);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const moves: Record<string, number> = {
      ArrowRight: focusIndex + 1,
      ArrowLeft: focusIndex - 1,
      Home: 0,
      End: buttons.length - 1,
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      moveFocus(target);
    }
  }

  return (
    <div
      role="toolbar"
      aria-label={`Formatting, ${fieldLabel}`}
      onKeyDown={onKeyDown}
      className="flex flex-wrap gap-1 border-b border-line p-1.5"
    >
      {buttons.map((button, index) => {
        const Icon = button.icon;
        const pressed = active[index];
        return (
          <button
            key={button.key}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            tabIndex={index === focusIndex ? 0 : -1}
            aria-label={button.label}
            title={button.label}
            aria-pressed={pressed === null || pressed === undefined ? undefined : pressed}
            onFocus={() => {
              setFocusIndex(index);
            }}
            onClick={(event) => {
              if (button.key === 'link') {
                onLink(event.currentTarget);
              } else if (button.key === 'image') {
                onImage(event.currentTarget);
              } else {
                button.run(editor);
              }
            }}
            className={cn(
              'inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-mute hover:bg-surf2 hover:text-ink',
              pressed === true && 'bg-surf2 text-ink',
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
          </button>
        );
      })}
    </div>
  );
}
