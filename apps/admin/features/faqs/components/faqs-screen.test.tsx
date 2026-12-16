import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminCategory,
  AdminFaqGroup,
  ListFaqGroupsQuery,
  PermissionKey,
  UpdateFaqBody,
  UpdateFaqGroupBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type * as Catalogue from '@/components/pickers/catalogue';
import type { PickedGame } from '@/components/pickers/game-picker';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { onePage } from '@/test/blog-samples';
import { sampleCategoryTree } from '@/test/category-samples';
import {
  FAQ_IDS,
  GAME_GROUP_ID,
  GAME_ID,
  SITE_GROUP_ID,
  sampleFaq,
  sampleFaqGroup,
  sampleGameFaqGroup,
} from '@/test/faq-samples';
import { memoryRouter } from '@/test/memory-router';

import type { NewFaqBody, NewFaqGroupBody } from '../api/faqs.api';

import { FaqsScreen } from './faqs-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listFaqGroups: vi.fn<(params: ListFaqGroupsQuery) => Promise<ListResult<AdminFaqGroup>>>(),
  createFaqGroup: vi.fn<(body: NewFaqGroupBody) => Promise<AdminFaqGroup>>(),
  updateFaqGroup: vi.fn<(groupId: string, body: UpdateFaqGroupBody) => Promise<AdminFaqGroup>>(),
  deleteFaqGroup: vi.fn<(groupId: string) => Promise<void>>(),
  createFaq: vi.fn<(groupId: string, body: NewFaqBody) => Promise<AdminFaqGroup>>(),
  updateFaq: vi.fn<(faqId: string, body: UpdateFaqBody) => Promise<AdminFaqGroup>>(),
  reorderFaqs: vi.fn<(groupId: string, faqIds: string[]) => Promise<AdminFaqGroup>>(),
  deleteFaq: vi.fn<(faqId: string) => Promise<void>>(),
}));
vi.mock('../api/faqs.api', () => api);

const catalogue = vi.hoisted(() => ({ readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>() }));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  readCategoryTree: catalogue.readCategoryTree,
}));

// The game picker searches the games; a button that picks Pixel Racer stands in for it.
vi.mock('@/components/pickers/game-picker', () => ({
  GamePickerDialog: ({
    open,
    onPick,
    onOpenChange,
  }: {
    open: boolean;
    onPick: (games: PickedGame[]) => void;
    onOpenChange: (open: boolean) => void;
  }): JSX.Element | null =>
    open ? (
      <button
        type="button"
        onClick={() => {
          onPick([
            {
              id: GAME_ID,
              slug: 'pixel-racer',
              title: 'Pixel Racer',
              status: 'PUBLISHED',
              isVisibleToPlayers: true,
              thumbnail: null,
            },
          ]);
          onOpenChange(false);
        }}
      >
        Pick Pixel Racer
      </button>
    ) : null,
}));

vi.mock('@/components/rich-text', () => ({
  RichTextField: ({ name, label }: { name: string; label: string }): JSX.Element => {
    const { control } = useFormContext();
    const { field } = useController({ control, name });
    return (
      <label>
        {label}
        <textarea
          value={typeof field.value === 'string' ? field.value : ''}
          onChange={(event) => {
            field.onChange(event.target.value);
          }}
        />
      </label>
    );
  },
}));

const SAVED_AT = '2026-12-05T10:00:00.000Z';
const NEW_GROUP_ID = '01900000-0000-7000-8000-000000000404';
const NEW_FAQ_ID = '01900000-0000-7000-8000-000000000414';

/** The groups the mocked API holds; changes write to it. */
let stored: AdminFaqGroup[] = [];

function replaceGroup(group: AdminFaqGroup): AdminFaqGroup {
  stored = stored.map((item) => (item.id === group.id ? group : item));
  return group;
}

function groupOf(faqId: string): AdminFaqGroup {
  const group = stored.find((item) => item.faqs.some((faq) => faq.id === faqId));
  if (group === undefined) {
    throw new Error(`no question ${faqId}`);
  }
  return group;
}

function renderScreen(
  permissions: readonly PermissionKey[] = ['faqs.manage', 'games.view'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<FaqsScreen />, { permissions });
}

function toasts(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

function groupCard(title: string): HTMLElement {
  return screen.getByRole('region', { name: title });
}

function questionsOf(title: string): string[] {
  const list = within(groupCard(title)).getByRole('list', { name: `Questions of ${title}` });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[1]?.textContent ?? '');
}

async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  rowLabel: string,
  action: string,
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${rowLabel}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
}

beforeEach(() => {
  toast.clear();
  memoryRouter.reset('/faqs');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  catalogue.readCategoryTree.mockReset().mockResolvedValue(sampleCategoryTree());
  stored = [sampleFaqGroup(), sampleGameFaqGroup()];
  api.listFaqGroups.mockImplementation((params) =>
    Promise.resolve(
      onePage(
        stored.filter((group) => params.scope === undefined || group.scope === params.scope),
        params.page,
        params.pageSize,
      ),
    ),
  );
  api.createFaq.mockImplementation((groupId, body) => {
    const group = stored.find((item) => item.id === groupId);
    if (group === undefined) {
      return Promise.reject(new Error('gone'));
    }
    const faq = sampleFaq({
      id: NEW_FAQ_ID,
      groupId,
      question: body.question,
      answerHtml: body.answerHtml,
      sortOrder: group.faqs.length,
    });
    return Promise.resolve(replaceGroup({ ...group, faqs: [...group.faqs, faq] }));
  });
  api.updateFaq.mockImplementation((faqId, body) => {
    const group = groupOf(faqId);
    const faqs = group.faqs.map((faq) =>
      faq.id === faqId
        ? { ...faq, isVisible: body.isVisible ?? faq.isVisible, updatedAt: SAVED_AT }
        : faq,
    );
    return Promise.resolve(replaceGroup({ ...group, faqs }));
  });
  api.reorderFaqs.mockImplementation((groupId, faqIds) => {
    const group = stored.find((item) => item.id === groupId);
    if (group === undefined) {
      return Promise.reject(new Error('gone'));
    }
    const faqs = faqIds.flatMap((id) => group.faqs.find((faq) => faq.id === id) ?? []);
    return Promise.resolve(replaceGroup({ ...group, faqs }));
  });
  api.createFaqGroup.mockImplementation((body) => {
    const group = sampleGameFaqGroup({
      id: NEW_GROUP_ID,
      title: body.title,
      isVisible: body.isVisible ?? true,
      faqs: [],
    });
    stored = [...stored, group];
    return Promise.resolve(group);
  });
  api.updateFaqGroup.mockImplementation((groupId, body) => {
    const group = stored.find((item) => item.id === groupId);
    if (group === undefined) {
      return Promise.reject(new Error('gone'));
    }
    return Promise.resolve(
      replaceGroup({ ...group, sortOrder: body.sortOrder ?? group.sortOrder, updatedAt: SAVED_AT }),
    );
  });
  api.deleteFaqGroup.mockImplementation((groupId) => {
    stored = stored.filter((group) => group.id !== groupId);
    return Promise.resolve();
  });
});

describe('the FAQs screen', () => {
  it('shows a skeleton, then every group with its place, questions and hidden marks', async () => {
    renderScreen();
    expect(screen.getByText('Loading the FAQ groups')).toBeDefined();
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    expect(within(groupCard('Playing on Zappyo')).getByText('Site FAQ')).toBeDefined();
    expect(questionsOf('Playing on Zappyo')).toEqual([
      'Are the games free?',
      'Do I need an account?',
      'Can I play offline?',
    ]);
    const game = groupCard('Pixel Racer questions');
    expect(within(game).getByText('Game FAQ · Pixel Racer')).toBeDefined();
    // The game group itself is hidden; so is the last site question.
    expect(within(game).getByText('Hidden')).toBeDefined();
    expect(within(groupCard('Playing on Zappyo')).getAllByText('Hidden')).toHaveLength(1);
    expect(screen.getByText('1–2 of 2')).toBeDefined();
  });

  it('keeps the scope filter in the URL and asks the API for that scope', async () => {
    const user = renderScreen();
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    await user.selectOptions(screen.getByLabelText('Shown on'), 'GAME');
    await waitFor(() => {
      expect(memoryRouter.replace).toHaveBeenLastCalledWith('/faqs?scope=GAME', { scroll: false });
    });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Playing on Zappyo' })).toBeNull();
    });
    expect(api.listFaqGroups.mock.lastCall?.[0]).toHaveProperty('scope', 'GAME');
    expect(screen.getByRole('region', { name: 'Pixel Racer questions' })).toBeDefined();
  });

  it('adds a question to a group, then shows it last', async () => {
    const user = renderScreen();
    const card = await screen.findByRole('region', { name: 'Pixel Racer questions' });
    await user.click(within(card).getByRole('button', { name: 'Add a question' }));
    const dialog = await screen.findByRole('dialog', { name: 'New question' });
    await user.type(within(dialog).getByLabelText('Question (required)'), 'Can I use a pad?');
    await user.type(within(dialog).getByLabelText('Answer'), '<p>Yes.</p>');
    await user.click(within(dialog).getByRole('button', { name: 'Add question' }));
    await waitFor(() => {
      expect(api.createFaq).toHaveBeenCalledWith(GAME_GROUP_ID, {
        question: 'Can I use a pad?',
        answerHtml: '<p>Yes.</p>',
        isVisible: true,
      });
    });
    await waitFor(() => {
      expect(questionsOf('Pixel Racer questions')).toEqual(['How do I drift?', 'Can I use a pad?']);
    });
    expect(toasts('success')).toContain(
      'Question added. The website updates within a few seconds.',
    );
  });

  it('saves a new question order for the group', async () => {
    const user = renderScreen();
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    await pickFromMenu(user, 'Do I need an account?', 'Move up');
    await waitFor(() => {
      expect(api.reorderFaqs).toHaveBeenCalledWith(SITE_GROUP_ID, [
        FAQ_IDS[1],
        FAQ_IDS[0],
        FAQ_IDS[2],
      ]);
    });
    await waitFor(() => {
      expect(questionsOf('Playing on Zappyo')[0]).toBe('Do I need an account?');
    });
  });

  it('shows a hidden question with its switch, sending the updatedAt it read', async () => {
    const user = renderScreen();
    await user.click(
      await screen.findByRole('switch', { name: 'Show "Can I play offline?" on the website' }),
    );
    await waitFor(() => {
      expect(api.updateFaq).toHaveBeenCalledWith(FAQ_IDS[2], {
        isVisible: true,
        updatedAt: '2026-12-02T10:00:00.000Z',
      });
    });
    await waitFor(() => {
      expect(within(groupCard('Playing on Zappyo')).queryByText('Hidden')).toBeNull();
    });
    expect(toasts('success')).toContain(
      '"Can I play offline?" is shown on the website. The website updates within a few seconds.',
    );
  });

  it('adds a game group by picking the game', async () => {
    const user = renderScreen();
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    await user.click(screen.getByRole('button', { name: 'New group' }));
    const dialog = await screen.findByRole('dialog', { name: 'New FAQ group' });
    await user.click(within(dialog).getByRole('radio', { name: 'Game FAQ' }));
    await user.type(within(dialog).getByLabelText('Title (required)'), 'Racing help');
    await user.click(within(dialog).getByRole('button', { name: 'Add group' }));
    expect(await within(dialog).findByText('Choose a game.')).toBeDefined();
    expect(api.createFaqGroup).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Choose a game…' }));
    await user.click(screen.getByRole('button', { name: 'Pick Pixel Racer' }));
    expect(within(dialog).getByText('Pixel Racer')).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Add group' }));
    await waitFor(() => {
      expect(api.createFaqGroup).toHaveBeenCalledWith({
        scope: 'GAME',
        gameId: GAME_ID,
        title: 'Racing help',
        isVisible: true,
      });
    });
    expect(await screen.findByRole('region', { name: 'Racing help' })).toBeDefined();
  });

  it('adds a category group from the category list', async () => {
    const user = renderScreen();
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    await user.click(screen.getByRole('button', { name: 'New group' }));
    const dialog = await screen.findByRole('dialog', { name: 'New FAQ group' });
    await user.click(within(dialog).getByRole('radio', { name: 'Category FAQ' }));
    const category = within(dialog).getByLabelText('Category (required)');
    await waitFor(() => {
      expect(within(category).getByRole('option', { name: 'Action / Shooter' })).toBeDefined();
    });
    await user.selectOptions(category, 'shooter');
    await user.type(within(dialog).getByLabelText('Title (required)'), 'Shooter help');
    await user.click(within(dialog).getByRole('button', { name: 'Add group' }));
    await waitFor(() => {
      expect(api.createFaqGroup).toHaveBeenCalledWith({
        scope: 'CATEGORY',
        categoryId: 'shooter',
        title: 'Shooter help',
        isVisible: true,
      });
    });
  });

  it('offers only the site and developer places without games.view', async () => {
    const user = renderScreen(['faqs.manage']);
    await screen.findByRole('region', { name: 'Playing on Zappyo' });
    await user.click(screen.getByRole('button', { name: 'New group' }));
    const dialog = await screen.findByRole('dialog', { name: 'New FAQ group' });
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['GLOBAL', 'DEVELOPER']);
    expect(catalogue.readCategoryTree).not.toHaveBeenCalled();
  });

  it('changes the order of a group from its menu', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Playing on Zappyo', 'Edit group…');
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Playing on Zappyo"' });
    expect(within(dialog).getByText(/Shown on: Site FAQ/)).toBeDefined();
    const order = within(dialog).getByLabelText('Order (required)');
    await user.clear(order);
    await user.type(order, '3');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateFaqGroup).toHaveBeenCalledWith(SITE_GROUP_ID, {
        sortOrder: 3,
        updatedAt: '2026-12-02T10:00:00.000Z',
      });
    });
  });

  it('asks before deleting a group, then deletes it', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Pixel Racer questions', 'Delete group…');
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Delete "Pixel Racer questions"?',
    });
    expect(within(dialog).getByText(/its 1 question disappear/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Delete group' }));
    await waitFor(() => {
      expect(api.deleteFaqGroup).toHaveBeenCalledWith(GAME_GROUP_ID);
    });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Pixel Racer questions' })).toBeNull();
    });
  });

  it('says when there are no groups, and shows the error with Try again', async () => {
    stored = [];
    api.listFaqGroups.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'r-1' }),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No FAQ groups yet')).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'New group' })).toHaveLength(2);
  });
});
