import { Editor } from '@tiptap/react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MediaAssetSummary } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { MediaPickerDialogProps } from '@/components/pickers/media-picker';
import { PanelConfigProvider } from '@/components/providers/panel-config';
import { TEST_PANEL_CONFIG } from '@/test/admin-users-samples';

import { LINK_ERROR } from './link-dialog';
import { RichTextEditor } from './rich-text-editor';

// The real picker is tested on its own; this one offers a single image.
const PICKED: MediaAssetSummary = {
  id: 'media-1',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/2026/12/red.webp',
  width: 640,
  height: 360,
  altText: 'A red square',
};
vi.mock('@/components/pickers/media-picker', () => ({
  MediaPickerDialog: ({ open, title, onPick, onOpenChange }: MediaPickerDialogProps) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <button
          type="button"
          onClick={() => {
            onPick(PICKED);
            onOpenChange(false);
          }}
        >
          Use the red square
        </button>
      </div>
    ) : null,
}));

const changes = vi.fn<(html: string) => void>();

function Harness({
  initial = '',
  readOnly = false,
  tables = false,
}: {
  initial?: string;
  readOnly?: boolean;
  tables?: boolean;
}): JSX.Element {
  const [value, setValue] = useState(initial);
  const [locked, setLocked] = useState(readOnly);
  return (
    <>
      <span id="label">Description</span>
      <RichTextEditor
        value={value}
        onChange={(html) => {
          changes(html);
          setValue(html);
        }}
        labelId="label"
        label="Description"
        readOnly={locked}
        tables={tables}
      />
      <output data-testid="value">{value}</output>
      <button
        type="button"
        onClick={() => {
          setValue('<p>Reset from the form</p>');
        }}
      >
        Reset
      </button>
      <button
        type="button"
        onClick={() => {
          setLocked((current) => !current);
        }}
      >
        Lock
      </button>
    </>
  );
}

/** The TipTap editor behind the text box (TipTap puts it on the editable element). */
function editorOf(textbox: HTMLElement): Editor {
  const editor: unknown = Reflect.get(textbox, 'editor');
  if (!(editor instanceof Editor)) {
    throw new Error('No editor on this element.');
  }
  return editor;
}

async function setup(props: Parameters<typeof Harness>[0] = {}): Promise<{
  user: ReturnType<typeof userEvent.setup>;
  textbox: HTMLElement;
  editor: Editor;
}> {
  changes.mockReset();
  const user = userEvent.setup();
  render(
    <PanelConfigProvider config={TEST_PANEL_CONFIG}>
      <Harness {...props} />
    </PanelConfigProvider>,
  );
  const textbox = await screen.findByRole('textbox', { name: 'Description' });
  return { user, textbox, editor: editorOf(textbox) };
}

function addressOf(dialog: HTMLElement): HTMLInputElement {
  const input = within(dialog).getByRole('textbox', { name: 'Address' });
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('The address is not an input.');
  }
  return input;
}

function storedValue(): string {
  return screen.getByTestId('value').textContent;
}

// jsdom has no ClipboardEvent; ProseMirror's pasteHTML makes one.
beforeAll(() => {
  vi.stubGlobal(
    'ClipboardEvent',
    class extends Event {
      clipboardData = null;
    },
  );
  // jsdom lays nothing out; ProseMirror asks where the cursor is when it scrolls to it.
  const noRects = (): DOMRectList => document.createElement('div').getClientRects();
  Range.prototype.getClientRects = noRects;
  Range.prototype.getBoundingClientRect = () =>
    document.createElement('div').getBoundingClientRect();
});

describe('RichTextEditor', () => {
  it('is a named multi-line text box that reports its HTML, and nothing when empty', async () => {
    const { editor, textbox } = await setup();
    expect(textbox.getAttribute('aria-multiline')).toBe('true');
    act(() => {
      editor.commands.insertContent('<h2>Rules</h2><p>Jump <strong>high</strong>.</p>');
    });
    expect(storedValue()).toBe('<h2>Rules</h2><p>Jump <strong>high</strong>.</p>');
    act(() => {
      editor.commands.clearContent(true);
    });
    expect(storedValue()).toBe('');
  });

  it('never lets pasted scripts or event attributes into the page or the value', async () => {
    const { editor, textbox } = await setup();
    act(() => {
      editor.view.pasteHTML(
        '<p onclick="alert(1)">Hello<script>alert(2)</script>' +
          '<img src="x" onerror="alert(3)"><a href="javascript:alert(4)" onmouseover="alert(5)">bad</a>' +
          '<a href="https://example.com" target="_blank" rel="opener">good</a></p>' +
          '<iframe src="https://evil.test"></iframe><style>p{color:red}</style>' +
          '<img src="data:image/png;base64,AAAA"><h1 style="color:red">Big</h1>',
      );
    });
    const html = storedValue();
    for (const unsafe of [
      'script',
      'onclick',
      'onerror',
      'onmouseover',
      'javascript:',
      'iframe',
      'style',
      'data:',
      'target',
      'alert',
    ]) {
      expect(html).not.toContain(unsafe);
      expect(textbox.innerHTML).not.toContain(unsafe);
    }
    expect(
      textbox.querySelector('script, iframe, style, img, h1, [onclick], [onerror]'),
    ).toBeNull();
    // The refused link stays as text; a pasted top heading becomes a paragraph (h1 belongs to the page).
    expect(html).toBe('<p>Hellobad<a href="https://example.com/">good</a></p><p>Big</p>');
  });

  it('reaches every toolbar button from one tab stop with the arrow keys, Home and End', async () => {
    const { user } = await setup({ tables: true });
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting, Description' });
    const buttons = within(toolbar).getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Heading 2',
      'Heading 3',
      'Heading 4',
      'Bold',
      'Italic',
      'Bulleted list',
      'Numbered list',
      'Link',
      'Image',
      'Table',
    ]);
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[0]]);

    await user.tab();
    expect(document.activeElement).toBe(buttons[0]);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons[1]?.getAttribute('tabindex')).toBe('0');
    expect(buttons[0]?.getAttribute('tabindex')).toBe('-1');
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(buttons[9]);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(buttons[0]);
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(buttons[9]);
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(buttons[0]);
    // Tab leaves the toolbar for the text.
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Description' }));

    // A button used with the mouse becomes the toolbar's tab stop.
    await user.click(screen.getByRole('button', { name: 'Italic' }));
    expect(screen.getByRole('button', { name: 'Italic' }).tabIndex).toBe(0);
    expect(buttons.filter((button) => button.tabIndex === 0)).toHaveLength(1);
  });

  it('leaves the text for the toolbar with Escape, as Tab moves between table cells', async () => {
    const { user, editor, textbox } = await setup({
      initial: '<table><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table>',
      tables: true,
    });
    // In the table: Tab would move to the next cell.
    act(() => {
      editor.commands.setTextSelection(4);
      textbox.focus();
    });
    expect(document.activeElement).toBe(textbox);
    expect(editor.isActive('tableCell')).toBe(true);
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Heading 2' }));
    await user.keyboard('{End}');
    await user.tab();
    expect(document.activeElement).toBe(textbox);
    await user.keyboard('{Escape}');
    // Back to the button that had focus last.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Table' }));
    expect(textbox.getAttribute('aria-describedby')).toBe('label-keys');
    expect(document.getElementById('label-keys')?.textContent).toBe(
      'Press Escape to move to the formatting toolbar.',
    );
  });

  it('formats from the toolbar and says which toggles are on', async () => {
    const { user, editor } = await setup({ initial: '<p>Jump</p>', tables: true });
    act(() => {
      // The word "Jump".
      editor.commands.setTextSelection({ from: 1, to: 5 });
    });
    const bold = screen.getByRole('button', { name: 'Bold' });
    expect(bold.getAttribute('aria-pressed')).toBe('false');
    await user.click(bold);
    expect(bold.getAttribute('aria-pressed')).toBe('true');
    expect(storedValue()).toBe('<p><strong>Jump</strong></p>');

    await user.click(screen.getByRole('button', { name: 'Heading 3' }));
    expect(screen.getByRole('button', { name: 'Heading 3' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(storedValue()).toBe('<h3><strong>Jump</strong></h3>');

    await user.click(screen.getByRole('button', { name: 'Italic' }));
    await user.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(storedValue()).toBe('<ul><li><p><strong><em>Jump</em></strong></p></li></ul>');
    await user.click(screen.getByRole('button', { name: 'Numbered list' }));
    expect(storedValue()).toContain('<ol><li>');
    await user.click(screen.getByRole('button', { name: 'Heading 2' }));
    await user.click(screen.getByRole('button', { name: 'Heading 4' }));
    expect(storedValue()).toContain('<h4>');

    act(() => {
      editor.commands.setContent('<p>Grid</p>');
      editor.commands.focus('end');
    });
    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(storedValue()).toContain('<table');
    expect(storedValue().match(/<th/g)).toHaveLength(3);
    // Toggles say on or off; actions do not.
    expect(screen.getByRole('button', { name: 'Table' }).hasAttribute('aria-pressed')).toBe(false);
    expect(screen.getByRole('button', { name: 'Image' }).hasAttribute('aria-pressed')).toBe(false);
  });

  it('has no table button unless the content type allows tables', async () => {
    await setup();
    expect(screen.queryByRole('button', { name: 'Table' })).toBeNull();
  });

  it.each([
    ['javascript:alert(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['ftp://files.example.com/game.zip'],
    ['//evil.example.com'],
    ['vbscript:msgbox'],
    ['not a link'],
  ])('refuses the link address %s', async (address) => {
    const { user, editor } = await setup({ initial: '<p>Play now</p>' });
    act(() => {
      editor.commands.selectAll();
    });
    await user.click(screen.getByRole('button', { name: 'Link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a link' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Address' }), address, {
      skipClick: false,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save link' }));
    expect(within(dialog).getByText(LINK_ERROR)).not.toBeNull();
    expect(
      within(dialog).getByRole('textbox', { name: 'Address' }).getAttribute('aria-invalid'),
    ).toBe('true');
    expect(changes).not.toHaveBeenCalled();
    expect(editor.getHTML()).toBe('<p>Play now</p>');
    // Typing again clears the message.
    await user.type(addressOf(dialog), 'x');
    expect(within(dialog).queryByText(LINK_ERROR)).toBeNull();
    expect(addressOf(dialog).hasAttribute('aria-invalid')).toBe(false);
  });

  it.each([
    ['https://example.com/rules', '<a href="https://example.com/rules">Play now</a>'],
    ['  /games/space-run  ', '<a href="/games/space-run">Play now</a>'],
    ['mailto:help@example.com', '<a href="mailto:help@example.com">Play now</a>'],
  ])('saves the link address %s and returns focus to the Link button', async (address, link) => {
    const { user, editor } = await setup({ initial: '<p>Play now</p>' });
    act(() => {
      editor.commands.selectAll();
    });
    const linkButton = screen.getByRole('button', { name: 'Link' });
    await user.click(linkButton);
    const dialog = await screen.findByRole('dialog', { name: 'Add a link' });
    expect(within(dialog).queryByRole('button', { name: 'Remove link' })).toBeNull();
    await user.type(within(dialog).getByRole('textbox', { name: 'Address' }), address);
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(storedValue()).toBe(`<p>${link}</p>`);
    expect(document.activeElement).toBe(linkButton);
  });

  it('edits and removes a link from the same dialog', async () => {
    const { user, editor } = await setup({
      initial: '<p><a href="https://example.com">Play now</a></p>',
    });
    act(() => {
      editor.commands.setTextSelection(3);
    });
    expect(screen.getByRole('button', { name: 'Link' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit the link' });
    expect(addressOf(dialog).value).toBe('https://example.com/');
    await user.click(within(dialog).getByRole('button', { name: 'Remove link' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(storedValue()).toBe('<p>Play now</p>');
  });

  it('inserts an image chosen in the media picker, with its alt text and size', async () => {
    const { user, editor } = await setup({ initial: '<p>Look</p>' });
    act(() => {
      editor.commands.focus('end');
    });
    await user.click(screen.getByRole('button', { name: 'Image' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Insert an image' })).getByRole('button', {
        name: 'Use the red square',
      }),
    );
    expect(storedValue()).toBe(
      '<p>Look</p><img src="https://assets.example.test/media/2026/12/red.webp" alt="A red square" width="640" height="360">',
    );
  });

  it('shows a value set by the form without reporting it as a change', async () => {
    const { user, textbox } = await setup({ initial: '<p>First</p>' });
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => {
      expect(textbox.textContent).toContain('Reset from the form');
    });
    expect(changes).not.toHaveBeenCalled();
  });

  it('is read-only without a toolbar for an admin who may not edit', async () => {
    const { textbox, editor } = await setup({ initial: '<p>Fixed</p>', readOnly: true });
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(textbox.getAttribute('aria-readonly')).toBe('true');
    expect(textbox.getAttribute('contenteditable')).toBe('false');
    expect(editor.isEditable).toBe(false);
  });

  it('locks and unlocks without reporting a change', async () => {
    const { user, textbox, editor } = await setup({ initial: '<p>Fixed</p>' });
    await user.click(screen.getByRole('button', { name: 'Lock' }));
    expect(editor.isEditable).toBe(false);
    expect(textbox.getAttribute('aria-readonly')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Lock' }));
    expect(editor.isEditable).toBe(true);
    expect(textbox.hasAttribute('aria-readonly')).toBe(false);
    expect(changes).not.toHaveBeenCalled();
  });

  it('keeps the title of a pasted link', async () => {
    const { editor } = await setup();
    act(() => {
      editor.view.pasteHTML('<p><a href="/games" title="All our games" class="x">Games</a></p>');
    });
    expect(storedValue()).toBe('<p><a href="/games" title="All our games">Games</a></p>');
  });

  it('keeps no pasted table where the content type has none', async () => {
    const { editor } = await setup();
    act(() => {
      editor.view.pasteHTML('<table><tbody><tr><td>One</td><td>Two</td></tr></tbody></table>');
    });
    // The cells' text stays, as one paragraph.
    expect(storedValue()).toBe('<p>OneTwo</p>');
  });
});
