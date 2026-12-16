import { act, screen, waitFor, within } from '@testing-library/react';
import { Editor } from '@tiptap/react';
import type { AdminCategory, AdminGameListItem, PermissionKey } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { RichTextEditor } from '@/components/rich-text/rich-text-editor';
import type { ListResult } from '@/services/api-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategoryTree } from '@/test/category-samples';
import { gamePage, sampleGame } from '@/test/game-samples';

import type * as Catalogue from './catalogue';

const calls = vi.hoisted(() => ({
  searchGames: vi.fn<(search: Catalogue.GameSearch) => Promise<ListResult<AdminGameListItem>>>(),
  readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>(),
}));
vi.mock('./catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  searchGames: calls.searchGames,
  readCategoryTree: calls.readCategoryTree,
}));

const GAMES = [
  sampleGame({ id: 'space-run', title: 'Space Run', status: 'PUBLISHED' }),
  sampleGame({ id: 'car-wash', title: 'Car Wash', status: 'DRAFT' }),
];

function Harness({ initial }: { initial: string }): JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <>
      <span id="label">Content</span>
      <RichTextEditor
        value={value}
        onChange={setValue}
        labelId="label"
        label="Content"
        internalLinks
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

async function setup(
  initial: string,
  permissions: readonly PermissionKey[] = ['blog.manage', 'games.view'],
): Promise<{ user: ReturnType<typeof renderInPanel>; editor: Editor }> {
  const user = renderInPanel(<Harness initial={initial} />, { permissions });
  const textbox = await screen.findByRole('textbox', { name: 'Content' });
  const editor: unknown = Reflect.get(textbox, 'editor');
  if (!(editor instanceof Editor)) {
    throw new Error('No editor on this element.');
  }
  return { user, editor };
}

function storedValue(): string {
  return screen.getByTestId('value').textContent;
}

async function openLinkDialog(user: ReturnType<typeof renderInPanel>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Link' }));
  return screen.findByRole('dialog', { name: 'Add a link' });
}

beforeAll(() => {
  // jsdom lays nothing out; ProseMirror asks where the cursor is when it scrolls to it.
  Range.prototype.getClientRects = () => document.createElement('div').getClientRects();
  Range.prototype.getBoundingClientRect = () =>
    document.createElement('div').getBoundingClientRect();
});

beforeEach(() => {
  calls.searchGames.mockReset();
  calls.readCategoryTree.mockReset();
  calls.searchGames.mockImplementation((search) =>
    Promise.resolve(
      gamePage(GAMES, {
        page: 1,
        pageSize: 20,
        sort: 'title',
        deleted: 'exclude',
        ...(search.includeDrafts ? {} : { status: 'PUBLISHED' }),
      }),
    ),
  );
  calls.readCategoryTree.mockResolvedValue(sampleCategoryTree());
});

describe('the internal link picker', () => {
  it('inserts a link to a published game, named after it, where nothing is selected', async () => {
    const { user, editor } = await setup('<p>Try this:</p>');
    act(() => {
      editor.commands.focus('end');
    });
    const dialog = await openLinkDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Choose a game…' }));
    const picker = await screen.findByRole('dialog', { name: 'Link to a game' });
    const list = await within(picker).findByRole('list', { name: 'Matching games' });
    // Published games only, with no way to include the others.
    expect(within(list).queryByText('Car Wash')).toBeNull();
    expect(within(picker).queryByRole('checkbox', { name: /not published/ })).toBeNull();
    expect(calls.searchGames).toHaveBeenCalledWith(
      { text: '', categoryId: '', includeDrafts: false },
      expect.anything(),
    );
    await user.click(within(list).getByRole('checkbox'));
    await user.click(within(picker).getByRole('button', { name: 'Link this game' }));

    const address = within(dialog).getByRole('textbox', { name: 'Address' });
    expect(address).toHaveProperty('value', '/games/space-run');
    await user.click(within(dialog).getByRole('button', { name: 'Save link' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(storedValue()).toBe('<p>Try this:<a href="/games/space-run">Space Run</a></p>');
  });

  it('links the selected text to a visible category', async () => {
    const { user, editor } = await setup('<p>Racing games</p>');
    act(() => {
      editor.commands.selectAll();
    });
    const dialog = await openLinkDialog(user);
    const category = within(dialog).getByRole('combobox', { name: 'Category' });
    await within(category).findByRole('option', { name: 'Racing / Cars' });
    // A hidden category has no page to link to.
    expect(within(category).queryByRole('option', { name: 'Puzzle' })).toBeNull();
    await user.selectOptions(category, 'racing');
    expect(within(dialog).getByRole('textbox', { name: 'Address' })).toHaveProperty(
      'value',
      '/category/racing',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save link' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(storedValue()).toBe('<p><a href="/category/racing">Racing games</a></p>');
  });

  it('is not offered without games.view; typed addresses still work', async () => {
    const { user } = await setup('<p>Text</p>', ['blog.manage']);
    const dialog = await openLinkDialog(user);
    expect(within(dialog).queryByRole('button', { name: 'Choose a game…' })).toBeNull();
    expect(within(dialog).getByRole('textbox', { name: 'Address' })).toBeDefined();
    expect(calls.readCategoryTree).not.toHaveBeenCalled();
  });
});
