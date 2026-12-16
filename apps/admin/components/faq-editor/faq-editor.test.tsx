import { screen, waitFor, within } from '@testing-library/react';
import { FAQ_GROUP_MAX_QUESTIONS, type AdminFaq } from '@zappyo/validation';
import { useRef, useState, type JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { FAQ_IDS, sampleFaq, sampleFaqs } from '@/test/faq-samples';

import { FaqEditor } from './faq-editor';
import type { FaqFormOutput } from './faq-form';

// The editor is TipTap in the browser; a plain text box stands in for it here.
vi.mock('@/components/rich-text', () => ({
  RichTextField: ({ name, label }: { name: string; label: string }): JSX.Element => {
    const { control } = useFormContext();
    const { field, fieldState } = useController({ control, name });
    return (
      <>
        <label>
          {label}
          <textarea
            value={typeof field.value === 'string' ? field.value : ''}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
          />
        </label>
        {fieldState.error === undefined ? null : <p>{fieldState.error.message}</p>}
      </>
    );
  },
}));

const calls = {
  onAdd: vi.fn<(values: FaqFormOutput) => Promise<void>>(),
  onChange: vi.fn<(faq: AdminFaq, values: FaqFormOutput) => Promise<void>>(),
  onToggleVisible: vi.fn<(faq: AdminFaq) => void>(),
  onDelete: vi.fn<(faq: AdminFaq) => Promise<void>>(),
  onReorder: vi.fn<(faqIds: string[]) => Promise<void>>(),
  onReloadLatest: vi.fn<() => Promise<void>>(),
};

function Harness({
  initial,
  readOnly = false,
}: {
  initial: AdminFaq[];
  readOnly?: boolean;
}): JSX.Element {
  const [faqs, setFaqs] = useState(initial);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        Site FAQ
      </h2>
      <FaqEditor
        label="Questions of Site FAQ"
        faqs={faqs}
        readOnly={readOnly}
        fallbackFocusTo={heading}
        {...calls}
        onReorder={async (ids) => {
          await calls.onReorder(ids);
          setFaqs(ids.flatMap((id) => faqs.find((faq) => faq.id === id) ?? []));
        }}
      />
    </>
  );
}

function renderEditor(initial = sampleFaqs(), readOnly = false): ReturnType<typeof renderInPanel> {
  return renderInPanel(<Harness initial={initial} readOnly={readOnly} />, {
    permissions: ['faqs.manage'],
  });
}

function shownQuestions(): string[] {
  const list = screen.getByRole('list', { name: 'Questions of Site FAQ' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[1]?.textContent ?? '');
}

async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  question: string,
  action: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: `Actions for ${question}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
}

beforeEach(() => {
  toast.clear();
  for (const mock of Object.values(calls)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the FAQ editor', () => {
  it('lists the questions in order and marks the hidden ones', () => {
    renderEditor();
    expect(shownQuestions()).toEqual([
      'Are the games free?',
      'Do I need an account?',
      'Can I play offline?',
    ]);
    const items = within(screen.getByRole('list', { name: 'Questions of Site FAQ' })).getAllByRole(
      'listitem',
    );
    expect(within(items[2] ?? document.body).getByText('Hidden')).toBeDefined();
    expect(within(items[0] ?? document.body).queryByText('Hidden')).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Show "Can I play offline?" on the website' })
        .getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('rejects an empty question and an empty answer, then adds the question', async () => {
    const user = renderEditor();
    await user.click(screen.getByRole('button', { name: 'Add a question' }));
    const dialog = await screen.findByRole('dialog', { name: 'New question' });
    await user.type(within(dialog).getByLabelText('Answer'), '<p></p>');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    expect(await within(dialog).findByText('Enter the question.')).toBeDefined();
    expect(within(dialog).getByText('Enter the answer.')).toBeDefined();
    expect(calls.onAdd).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Question (required)'), 'Is there sound?');
    await user.clear(within(dialog).getByLabelText('Answer'));
    await user.type(within(dialog).getByLabelText('Answer'), '<p>Yes.</p>');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    await waitFor(() => {
      expect(calls.onAdd).toHaveBeenCalledWith({
        question: 'Is there sound?',
        answerHtml: '<p>Yes.</p>',
        isVisible: true,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('saves a new order from the row menu, every question once', async () => {
    const user = renderEditor();
    await pickFromMenu(user, 'Are the games free?', 'Move down');
    await waitFor(() => {
      expect(calls.onReorder).toHaveBeenCalledWith([FAQ_IDS[1], FAQ_IDS[0], FAQ_IDS[2]]);
    });
    await waitFor(() => {
      expect(shownQuestions()[0]).toBe('Do I need an account?');
    });
  });

  it('edits a question in its dialog and shows or hides one with its switch', async () => {
    const user = renderEditor();
    await user.click(screen.getByRole('button', { name: 'Do I need an account?' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit question' });
    const question = within(dialog).getByLabelText('Question (required)');
    await user.clear(question);
    await user.type(question, 'Do I need to sign up?');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(calls.onChange).toHaveBeenCalledWith(expect.objectContaining({ id: FAQ_IDS[1] }), {
        question: 'Do I need to sign up?',
        answerHtml: '<p>No.</p>',
        isVisible: true,
      });
    });

    await user.click(
      screen.getByRole('switch', { name: 'Show "Can I play offline?" on the website' }),
    );
    expect(calls.onToggleVisible).toHaveBeenCalledWith(expect.objectContaining({ id: FAQ_IDS[2] }));
  });

  it('asks before deleting a question', async () => {
    const user = renderEditor();
    await pickFromMenu(user, 'Can I play offline?', 'Delete…');
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Delete "Can I play offline?"?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Delete question' }));
    await waitFor(() => {
      expect(calls.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: FAQ_IDS[2] }));
    });
  });

  it('turns Add off once the group holds the most questions', () => {
    renderEditor(
      Array.from({ length: FAQ_GROUP_MAX_QUESTIONS }, (_, index) =>
        sampleFaq({
          id: `01900000-0000-7000-8000-${String(index).padStart(12, '0')}`,
          question: `Question ${String(index)}`,
        }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Add a question' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getByText(/holds at most 100 questions/)).toBeDefined();
  });

  it('only shows the questions when read only', () => {
    renderEditor(sampleFaqs(), true);
    expect(shownQuestions()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Add a question' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Actions for/ })).toBeNull();
    expect(screen.getByText('Hidden')).toBeDefined();
  });

  it('says when the group has no questions yet', () => {
    renderEditor([]);
    expect(screen.getByText('No questions yet.')).toBeDefined();
  });
});
