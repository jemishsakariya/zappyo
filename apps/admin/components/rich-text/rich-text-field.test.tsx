import { Editor } from '@tiptap/react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { AppForm, useAppForm } from '@/components/form';
import { PanelConfigProvider } from '@/components/providers/panel-config';
import { TEST_PANEL_CONFIG } from '@/test/admin-users-samples';

import { RichTextField } from './rich-text-field';

// The picker is not used here.
vi.mock('@/components/pickers/media-picker', () => ({ MediaPickerDialog: () => null }));

const PageSchema = z.object({
  description: z.string().min(1, 'Write a description.'),
});
type PageValues = z.input<typeof PageSchema>;

const save = vi.fn<(values: PageValues) => Promise<undefined>>();

function PageForm({
  readOnly = false,
  hint = 'Shown on the page.',
}: {
  readOnly?: boolean;
  /** `null` for a field without a hint. */
  hint?: string | null;
}): JSX.Element {
  const form = useAppForm(PageSchema, { description: '<p>Old</p>' });
  return (
    <PanelConfigProvider config={TEST_PANEL_CONFIG}>
      <AppForm form={form} label="Page" onSave={save}>
        <RichTextField<PageValues>
          name="description"
          label="Description"
          hint={hint ?? undefined}
          required
          readOnly={readOnly}
        />
      </AppForm>
    </PanelConfigProvider>
  );
}

/** The texts the text box is described by, in order. */
function descriptions(textbox: HTMLElement): (string | undefined)[] {
  return (textbox.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent);
}

function editorOf(textbox: HTMLElement): Editor {
  const editor: unknown = Reflect.get(textbox, 'editor');
  if (!(editor instanceof Editor)) {
    throw new Error('No editor on this element.');
  }
  return editor;
}

describe('RichTextField', () => {
  it('loads the editor, names it with the label and describes it with the hint', async () => {
    render(<PageForm />);
    const textbox = await screen.findByRole('textbox', { name: 'Description (required)' });
    expect(textbox.getAttribute('aria-required')).toBe('true');
    expect(textbox.getAttribute('aria-invalid')).toBeNull();
    expect(descriptions(textbox)).toEqual([
      'Shown on the page.',
      'Press Escape to move to the formatting toolbar.',
    ]);
    expect(textbox.innerHTML).toBe('<p>Old</p>');
  });

  it('has no hint paragraph when the field has no hint', async () => {
    render(<PageForm hint={null} />);
    const textbox = await screen.findByRole('textbox', { name: 'Description (required)' });
    const fieldId = (textbox.getAttribute('aria-labelledby') ?? '').replace(/-label$/, '');
    expect(document.getElementById(`${fieldId}-hint`)).toBeNull();
    expect(descriptions(textbox)).toEqual(['Press Escape to move to the formatting toolbar.']);
  });

  it('saves the HTML written in the editor', async () => {
    save.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<PageForm />);
    const textbox = await screen.findByRole('textbox', { name: 'Description (required)' });
    act(() => {
      editorOf(textbox).commands.setContent('<h2>New</h2><p>Text</p>', { emitUpdate: true });
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith({ description: '<h2>New</h2><p>Text</p>' });
    });
  });

  it('shows the schema error under the editor and ties it to the text box', async () => {
    const user = userEvent.setup();
    render(<PageForm />);
    const textbox = await screen.findByRole('textbox', { name: 'Description (required)' });
    act(() => {
      editorOf(textbox).commands.clearContent(true);
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(textbox.getAttribute('aria-invalid')).toBe('true');
    });
    expect(descriptions(textbox)).toEqual([
      'Write a description.',
      'Press Escape to move to the formatting toolbar.',
    ]);
    expect(screen.queryByText('Shown on the page.')).toBeNull();
  });

  it('shows the text without a toolbar when the admin may not edit it', async () => {
    render(<PageForm readOnly />);
    const textbox = await screen.findByRole('textbox', { name: 'Description (required)' });
    expect(textbox.getAttribute('aria-readonly')).toBe('true');
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(descriptions(textbox)).toEqual(['Shown on the page.']);
  });
});
