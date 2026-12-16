import { act, screen, waitFor, within } from '@testing-library/react';
import type { AdminTag, ListTagsQuery, UpdateTagBody } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { sampleTag, sampleTags, tagPage } from '@/test/tag-samples';

import type { NewTagBody } from '../api/tags.api';
import { tagKeys } from '../api/tags.queries';
import { TagsScreen } from './tags-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listTags: vi.fn<(params: ListTagsQuery) => Promise<ListResult<AdminTag>>>(),
  getTag: vi.fn<(id: string) => Promise<AdminTag>>(),
  createTag: vi.fn<(body: NewTagBody) => Promise<AdminTag>>(),
  updateTag: vi.fn<(id: string, body: UpdateTagBody) => Promise<AdminTag>>(),
  mergeTag: vi.fn<(id: string, body: { targetTagId: string }) => Promise<AdminTag>>(),
  deleteTag: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/tags.api', () => api);

// The SEO card in the edit dialog reads its own route (tested with the card).
vi.mock('@/features/seo/api/seo.api', async () => {
  const { sampleSeoMetadata } = await import('@/test/seo-samples');
  return {
    getSeoMetadata: () => Promise.resolve(sampleSeoMetadata({ entityType: 'tag' })),
    saveSeoMetadata: () => Promise.resolve(sampleSeoMetadata({ entityType: 'tag' })),
  };
});

/** The tags the mocked API holds; tests change it to show what a change did. */
let stored: AdminTag[] = [];

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-9' });
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<TagsScreen />, { permissions: ['tags.manage'] });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

/** The table row of a tag. */
async function rowOf(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name });
  const row = button.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

/** Opens a row's menu and picks an action; returns the dialog it opens. */
async function openFromMenu(
  user: ReturnType<typeof renderInPanel>,
  name: string,
  action: 'Merge into another tag…' | 'Delete…',
): Promise<HTMLElement> {
  await rowOf(name);
  await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
  return screen.findByRole('alertdialog');
}

/** The tag names the merge dialog offers, as their radio buttons are labelled. */
function offered(dialog: HTMLElement): string[] {
  return within(dialog)
    .queryAllByRole('radio')
    .map((radio) => radio.closest('label')?.textContent ?? '');
}

beforeEach(() => {
  memoryRouter.reset('/tags');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  stored = sampleTags();
  api.listTags.mockImplementation((params) => Promise.resolve(tagPage(stored, params)));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the tags table', () => {
  it('shows a loading state, then each tag with its address, visibility and published games', async () => {
    let answer: (page: ListResult<AdminTag>) => void = () => undefined;
    api.listTags.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderScreen();
    expect(screen.getByText('Loading the tags').getAttribute('role')).toBe('status');
    expect(api.listTags.mock.calls[0]?.[0]).toMatchObject({ page: 1, sort: 'name' });

    answer(tagPage(stored, { page: 1, pageSize: 24, sort: 'name' }));
    const puzzle = await rowOf('Puzzle');
    expect(within(puzzle).getByText('/tag/puzzle')).toBeDefined();
    expect(within(puzzle).getByText('3 games')).toBeDefined();
    expect(within(puzzle).getByText('Visible')).toBeDefined();
    expect(within(await rowOf('Logic')).getByText('1 game')).toBeDefined();
    const pixel = await rowOf('Pixel art');
    expect(within(pixel).getByText('Hidden')).toBeDefined();
    expect(within(pixel).getByText('0 games')).toBeDefined();
  });

  it('marks a tag kept out of search results (P4-AD-02)', async () => {
    stored = [
      sampleTag({ id: 'puzzle', name: 'Puzzle' }),
      sampleTag({ id: 'old', name: 'Old', isIndexable: false }),
    ];
    renderScreen();
    expect(within(await rowOf('Old')).getByText('Not in search')).toBeDefined();
    expect(within(await rowOf('Puzzle')).queryByText('Not in search')).toBeNull();
  });

  it('shows the tag’s SEO fields in its edit dialog', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Puzzle' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('form', { name: 'Search engines and sharing' }),
    ).toBeDefined();
    expect(
      within(dialog).getByRole('switch', { name: 'Search engines may list this page' }),
    ).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listTags.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    renderScreen();
    expect(await screen.findByText('We could not load the tags')).toBeDefined();
    expect(screen.getByText(/req-9/)).toBeDefined();
  });

  it('shows the empty state, which offers the first tag', async () => {
    stored = [];
    const user = renderScreen();
    expect(await screen.findByText('No tags yet')).toBeDefined();
    const buttons = screen.getAllByRole('button', { name: 'New tag' });
    expect(buttons).toHaveLength(2);
    const inEmptyState = buttons[1];
    if (inEmptyState === undefined) {
      throw new Error('No New tag button in the empty state.');
    }
    await user.click(inEmptyState);
    expect(await screen.findByRole('dialog', { name: 'New tag' })).toBeDefined();
  });

  it('says when a search matches nothing, and searches the API by name or slug', async () => {
    const user = renderScreen();
    await rowOf('Puzzle');
    await user.type(screen.getByLabelText('Search by name or slug'), 'racing');
    expect(await screen.findByText('No tags match these filters')).toBeDefined();
    expect(api.listTags).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'racing' }),
      expect.anything(),
    );
  });

  it('sorts by published games, most first', async () => {
    const user = renderScreen();
    await rowOf('Puzzle');
    await user.click(screen.getByRole('button', { name: /Published games/ }));
    await waitFor(() => {
      expect(api.listTags).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: '-gamesCount' }),
        expect.anything(),
      );
    });
  });
});

describe('creating and editing a tag', () => {
  it('creates a tag with a slug made from its name, and loads the table again', async () => {
    api.createTag.mockImplementation((body) => {
      const tag = sampleTag({ id: 'two-players', name: body.name, slug: body.slug ?? '' });
      stored = [...stored, tag];
      return Promise.resolve(tag);
    });
    const user = renderScreen();
    await rowOf('Puzzle');
    await user.click(screen.getByRole('button', { name: 'New tag' }));
    const dialog = await screen.findByRole('dialog', { name: 'New tag' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'Two players');
    expect(within(dialog).getByLabelText('Slug (required)')).toHaveProperty('value', 'two-players');
    await user.type(within(dialog).getByLabelText('Description'), 'Games for two.');
    await user.click(within(dialog).getByRole('button', { name: 'Create tag' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.createTag).toHaveBeenCalledWith({
      name: 'Two players',
      slug: 'two-players',
      description: 'Games for two.',
      isVisible: true,
    });
    expect(await screen.findByRole('button', { name: 'Two players' })).toBeDefined();
    expect(successToasts()).toEqual(['Tag created']);
    // Focus goes back to the button that opened the dialog.
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New tag' }));
    });
  });

  it('puts a slug another tag uses on the slug field, and keeps the dialog open', async () => {
    api.createTag.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another tag already uses this slug.'),
    );
    const user = renderScreen();
    await rowOf('Puzzle');
    await user.click(screen.getByRole('button', { name: 'New tag' }));
    const dialog = await screen.findByRole('dialog', { name: 'New tag' });
    await user.type(within(dialog).getByLabelText('Name (required)'), 'Puzzle');
    await user.click(within(dialog).getByRole('button', { name: 'Create tag' }));

    expect(await within(dialog).findByText('Another tag already uses this slug.')).toBeDefined();
    expect(within(dialog).getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(screen.getByRole('dialog', { name: 'New tag' })).toBe(dialog);
    expect(successToasts()).toEqual([]);
  });

  it('edits a tag from its name, saves against the version shown, and gives focus back', async () => {
    api.updateTag.mockImplementation((id, body) => {
      stored = stored.map((tag) => (tag.id === id ? { ...tag, name: body.name ?? tag.name } : tag));
      return Promise.resolve(sampleTag());
    });
    const user = renderScreen();
    const opener = await screen.findByRole('button', { name: 'Logic' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    const name = within(dialog).getByLabelText('Name (required)');
    expect(name).toHaveProperty('value', 'Logic');
    expect(within(dialog).getByLabelText('Slug (required)')).toHaveProperty('value', 'logic');
    expect(within(dialog).getByRole('checkbox', { name: /Shown on the website/ })).toHaveProperty(
      'checked',
      true,
    );
    await user.clear(name);
    await user.type(name, 'Logic games');
    // The slug was made from the name, so it still follows it (conventions.md section 3, rule 6).
    expect(within(dialog).getByLabelText('Slug (required)')).toHaveProperty('value', 'logic-games');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.updateTag).toHaveBeenCalledWith('logic', {
      name: 'Logic games',
      slug: 'logic-games',
      description: '',
      isVisible: true,
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
    expect(successToasts()).toEqual(['Tag saved. The website updates within a few seconds.']);
    expect(await screen.findByRole('button', { name: 'Logic games' })).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe('Logic games');
    });
  });

  it('warns that the old address will redirect when a visible tag’s slug changes (P4-AD-04)', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Logic' }));
    const visible = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    await user.type(within(visible).getByLabelText('Slug (required)'), '-games');
    expect(within(visible).getByText(/the old address redirects to it/)).toBeDefined();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(within(visible).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    await user.click(await screen.findByRole('button', { name: 'Pixel art' }));
    const hidden = await screen.findByRole('dialog', { name: 'Edit "Pixel art"' });
    await user.type(within(hidden).getByLabelText('Slug (required)'), '-games');
    expect(within(hidden).queryByText(/the old address redirects to it/)).toBeNull();
  });

  it('saves against the version it opened, even when a newer one arrives in the background', async () => {
    api.updateTag.mockResolvedValue(sampleTag());
    const client = createQueryClient();
    const user = renderInPanel(<TagsScreen />, { permissions: ['tags.manage'], client });
    await user.click(await screen.findByRole('button', { name: 'Logic' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    stored = stored.map((tag) =>
      tag.id === 'logic' ? { ...tag, updatedAt: '2026-12-03T10:00:00.000Z' } : tag,
    );
    await act(async () => {
      await client.refetchQueries({ queryKey: tagKeys.lists() });
    });
    await user.type(within(dialog).getByLabelText('Name (required)'), ' X');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateTag).toHaveBeenCalledWith(
        'logic',
        expect.objectContaining({ updatedAt: '2026-11-02T10:00:00.000Z' }),
      );
    });
  });

  it('sends focus to the heading when the saved tag is no longer on the page', async () => {
    // Renamed past the end of the page: the next load no longer has its row.
    api.updateTag.mockImplementation((id) => {
      stored = stored.filter((tag) => tag.id !== id);
      return Promise.resolve(sampleTag());
    });
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Logic' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    await user.type(within(dialog).getByLabelText('Name (required)'), ' X');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Logic' })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Tags' }));
    });
  });

  it('after someone else saved the tag, loads the latest version into the dialog', async () => {
    api.updateTag.mockRejectedValue(
      apiError(409, 'STALE_UPDATE', 'Someone else changed this tag. Reload and try again.'),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Logic' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    await user.type(within(dialog).getByLabelText('Name (required)'), ' X');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const stale = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    // The other admin's version, saved while the notice is open: the reload must fetch it.
    stored = stored.map((tag) =>
      tag.id === 'logic'
        ? { ...tag, name: 'Logic puzzles', updatedAt: '2026-12-03T10:00:00.000Z' }
        : tag,
    );
    await user.click(within(stale).getByRole('button', { name: 'Load the latest version' }));

    const fresh = await screen.findByRole('dialog', { name: 'Edit "Logic puzzles"' });
    await waitFor(() => {
      expect(within(fresh).getByLabelText('Name (required)')).toHaveProperty(
        'value',
        'Logic puzzles',
      );
    });
    api.updateTag.mockResolvedValue(sampleTag());
    await user.click(within(fresh).getByRole('button', { name: 'Save' }));
    // Nothing changed after the reload, so there is nothing to save yet.
    expect(within(fresh).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  });

  it('asks before closing a dialog with unsaved changes, and stays open when the admin keeps them', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Logic' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    await user.keyboard('{Escape}');
    // Nothing typed yet: it closes without asking.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(ask).not.toHaveBeenCalled();
    expect(dialog.isConnected).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Logic' }));
    const again = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    await user.type(within(again).getByLabelText('Name (required)'), ' X');
    await user.keyboard('{Escape}');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Edit "Logic"' })).toBe(again);

    ask.mockReturnValue(true);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.updateTag).not.toHaveBeenCalled();
  });
});

describe('opening a tag from a link (P4-AD-06)', () => {
  it('opens the edit dialog of a tag on the page, and closing it takes the link out of the address', async () => {
    memoryRouter.reset('/tags?edit=logic');
    const user = renderScreen();
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Logic"' });
    expect(api.getTag).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(memoryRouter.current()).toBe('/tags');
  });

  it('reads a tag that is not on the page on its own', async () => {
    memoryRouter.reset('/tags?edit=far-away');
    api.getTag.mockResolvedValue(sampleTag({ id: 'far-away', name: 'Far away', slug: 'far-away' }));
    renderScreen();
    const dialog = await screen.findByRole('dialog', { name: 'Edit "Far away"' });
    expect(within(dialog).getByLabelText('Slug (required)')).toHaveProperty('value', 'far-away');
    expect(api.getTag).toHaveBeenCalledWith('far-away', expect.anything());
  });

  it('says so when the linked tag is gone, and leaves the table as it is', async () => {
    memoryRouter.reset('/tags?edit=gone');
    api.getTag.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Tag not found.'));
    renderScreen();
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toEqual(['Tag not found.']);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(memoryRouter.current()).toBe('/tags');
    expect(await screen.findByRole('button', { name: 'Logic' })).toBeDefined();
  });
});

describe('merging a tag', () => {
  it('finds the target by search, asks for the name, merges, and sends focus to the heading', async () => {
    api.mergeTag.mockImplementation((id) => {
      stored = stored.filter((tag) => tag.id !== id);
      return Promise.resolve(sampleTag({ id: 'logic', name: 'Logic' }));
    });
    const user = renderScreen();
    const dialog = await openFromMenu(user, 'Puzzle', 'Merge into another tag…');
    expect(
      within(dialog).getByRole('heading', { name: 'Merge "Puzzle" into another tag?' }),
    ).toBeDefined();

    // Every other tag is offered; never the tag itself.
    await waitFor(() => {
      expect(offered(dialog)).toEqual(['Logic /logic', 'Pixel art /pixel-art']);
    });
    const confirm = within(dialog).getByRole('button', { name: 'Merge tags' });
    expect(confirm).toHaveProperty('disabled', true);

    await user.type(within(dialog).getByLabelText('Find the tag to merge into'), 'log');
    await waitFor(() => {
      expect(offered(dialog)).toEqual(['Logic /logic']);
    });
    expect(api.listTags).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'log', pageSize: 11 }),
      expect.anything(),
    );
    // The name typed, but no tag chosen yet: still off.
    await user.type(within(dialog).getByLabelText('Type "Puzzle" to confirm'), 'Puzzle');
    expect(confirm).toHaveProperty('disabled', true);
    await user.click(within(dialog).getByRole('radio', { name: /Logic/ }));
    expect(
      within(dialog).getByText(
        'Games tagged "Puzzle" get "Logic" instead (a game with both keeps it once). "Puzzle" is deleted.',
      ),
    ).toBeDefined();
    expect(confirm).toHaveProperty('disabled', false);
    await user.click(confirm);

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.mergeTag).toHaveBeenCalledWith('puzzle', { targetTagId: 'logic' });
    expect(successToasts()).toEqual(['Puzzle merged into Logic']);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Puzzle' })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Tags' }));
    });
  });

  it('says when no other tag matches, and when more match than it shows', async () => {
    stored = [
      sampleTag(),
      ...Array.from({ length: 12 }, (_, index) =>
        sampleTag({ id: `arcade-${index + 1}`, name: `Arcade ${index + 1}` }),
      ),
    ];
    const user = renderScreen();
    const dialog = await openFromMenu(user, 'Puzzle', 'Merge into another tag…');
    await waitFor(() => {
      expect(offered(dialog)).toHaveLength(10);
    });
    expect(within(dialog).getByText('More tags match. Type more of the name.')).toBeDefined();

    await user.type(within(dialog).getByLabelText('Find the tag to merge into'), 'puzz');
    expect(await within(dialog).findByText('No other tag matches.')).toBeDefined();
    expect(offered(dialog)).toEqual([]);
    expect(within(dialog).queryByText('More tags match. Type more of the name.')).toBeNull();
  });

  it('shows ten of the matching tags when the page holds more, and says more match', async () => {
    stored = [
      sampleTag(),
      ...Array.from({ length: 11 }, (_, index) =>
        sampleTag({ id: `arcade-${index + 1}`, name: `Arcade ${index + 1}` }),
      ),
    ];
    const user = renderScreen();
    const dialog = await openFromMenu(user, 'Puzzle', 'Merge into another tag…');
    await user.type(within(dialog).getByLabelText('Find the tag to merge into'), 'arcade');
    // Eleven others on the page, and no more in all: ten shown, and "more match".
    await waitFor(() => {
      expect(api.listTags).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'arcade' }),
        expect.anything(),
      );
    });
    await waitFor(() => {
      expect(offered(dialog)[0]).toBe('Arcade 1 /arcade-1');
    });
    expect(offered(dialog)).toHaveLength(10);
    expect(within(dialog).getByText('More tags match. Type more of the name.')).toBeDefined();
  });

  it('shows a refusal in the dialog and merges nothing', async () => {
    api.mergeTag.mockRejectedValue(apiError(404, 'NOT_FOUND', 'This tag does not exist.'));
    const user = renderScreen();
    const dialog = await openFromMenu(user, 'Puzzle', 'Merge into another tag…');
    await user.click(await within(dialog).findByRole('radio', { name: /Logic/ }));
    await user.type(within(dialog).getByLabelText('Type "Puzzle" to confirm'), 'Puzzle');
    await user.click(within(dialog).getByRole('button', { name: 'Merge tags' }));
    expect(await within(dialog).findByText(/This tag does not exist\./)).toBeDefined();
    expect(successToasts()).toEqual([]);
  });
});

describe('deleting a tag', () => {
  it('asks first, deletes, loads the table again and sends focus to the heading', async () => {
    api.deleteTag.mockImplementation((id) => {
      stored = stored.filter((tag) => tag.id !== id);
      return Promise.resolve();
    });
    const user = renderScreen();
    await rowOf('Logic');
    await user.click(screen.getByRole('button', { name: 'Actions for Logic' }));
    const items = within(await screen.findByRole('menu')).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Edit…',
      'Merge into another tag…',
      'Delete…',
    ]);
    // Merge and delete are destructive: after the divider, in the danger colour.
    expect(items.map((item) => item.classList.contains('text-danger'))).toEqual([
      false,
      true,
      true,
    ]);
    await user.keyboard('{Escape}');
    const dialog = await openFromMenu(user, 'Logic', 'Delete…');
    expect(within(dialog).getByRole('heading', { name: 'Delete "Logic"?' })).toBeDefined();
    expect(
      within(dialog).getByText(
        'It is taken off every game that has it, and deleted. This cannot be undone.',
      ),
    ).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Delete tag' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.deleteTag).toHaveBeenCalledWith('logic');
    expect(successToasts()).toEqual(['Logic deleted']);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Logic' })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Tags' }));
    });
  });
});
