import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminCategory,
  AdminGameListItem,
  AdminHomepageSection,
  CreateHomepageSectionBody,
  ReplaceHomepageSectionGamesBody,
  UpdateHomepageSectionBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import type * as Catalogue from '@/components/pickers/catalogue';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategoryTree } from '@/test/category-samples';
import { gamePage, sampleGame } from '@/test/game-samples';
import { sampleSection, sampleSectionGame, sampleSectionTypes } from '@/test/homepage-samples';

import { HomepageSectionDialog } from './homepage-section-dialog';

const api = vi.hoisted(() => ({
  listSections: vi.fn<() => Promise<AdminHomepageSection[]>>(),
  listSectionTypes: vi.fn(),
  createSection: vi.fn<(body: CreateHomepageSectionBody) => Promise<AdminHomepageSection>>(),
  updateSection:
    vi.fn<(id: string, body: UpdateHomepageSectionBody) => Promise<AdminHomepageSection>>(),
  reorderSections: vi.fn(),
  replaceSectionGames:
    vi.fn<(id: string, body: ReplaceHomepageSectionGamesBody) => Promise<AdminHomepageSection>>(),
  deleteSection: vi.fn(),
}));
vi.mock('../api/homepage.api', () => api);

const calls = vi.hoisted(() => ({
  searchGames: vi.fn<(search: Catalogue.GameSearch) => Promise<ListResult<AdminGameListItem>>>(),
  readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>(),
}));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  searchGames: calls.searchGames,
  readCategoryTree: calls.readCategoryTree,
}));

const UPDATED_AT = '2026-12-02T10:00:00.000Z';
const SAVED_AT = '2026-12-03T10:00:00.000Z';

function renderDialog(
  section: AdminHomepageSection | null,
  onClose = vi.fn<() => void>(),
): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <HomepageSectionDialog
      section={section}
      types={sampleSectionTypes()}
      onClose={onClose}
      onStale={() => Promise.resolve()}
      returnFocusTo={{ current: null }}
      fallbackFocusTo={{ current: null }}
    />,
    { permissions: ['homepage.manage', 'games.view'] },
  );
}

function typeSelect(): HTMLSelectElement {
  const select = screen.getByLabelText(/^Section type/);
  if (!(select instanceof HTMLSelectElement)) {
    throw new Error('No type select.');
  }
  return select;
}

/** Chooses games in the picker, by title, and closes it with "Use these games". */
async function chooseGames(
  user: ReturnType<typeof renderInPanel>,
  titles: readonly string[],
): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Choose games…' }));
  const list = await screen.findByRole('list', { name: 'Matching games' });
  for (const title of titles) {
    const item = await within(list).findByText(title);
    const row = item.closest('li');
    if (row === null) {
      throw new Error(`No row for ${title}.`);
    }
    await user.click(within(row).getByRole('checkbox'));
  }
  await user.click(screen.getByRole('button', { name: 'Use these games' }));
}

beforeEach(() => {
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  calls.searchGames
    .mockReset()
    .mockImplementation(() =>
      Promise.resolve(
        gamePage(
          [
            sampleGame({ id: 'car-racing', title: 'Car Racing', status: 'PUBLISHED' }),
            sampleGame({ id: 'puzzle-box', title: 'Puzzle Box', status: 'PUBLISHED' }),
          ],
          { page: 1, pageSize: 20, sort: 'title', deleted: 'exclude', status: 'PUBLISHED' },
        ),
      ),
    );
  calls.readCategoryTree.mockReset().mockResolvedValue(sampleCategoryTree());
  api.createSection.mockImplementation((body) =>
    Promise.resolve(
      sampleSection({
        id: 'new-section',
        title: body.title,
        type: body.type,
        settings: body.settings,
        updatedAt: UPDATED_AT,
      }),
    ),
  );
  api.updateSection.mockImplementation((id, body) =>
    Promise.resolve(
      sampleSection({
        id,
        updatedAt: SAVED_AT,
        ...(body.title === undefined ? {} : { title: body.title }),
      }),
    ),
  );
  api.replaceSectionGames.mockImplementation((id) =>
    Promise.resolve(sampleSection({ id, updatedAt: SAVED_AT })),
  );
});

describe('the homepage section dialog', () => {
  it('starts a new section as a custom list, which needs at least one game', async () => {
    const onClose = vi.fn<() => void>();
    const user = renderDialog(null, onClose);
    expect(typeSelect().value).toBe('MANUAL');
    expect(screen.getByText('Games you choose, in the order you choose.')).toBeTruthy();
    await user.type(screen.getByLabelText(/^Title/), 'Racing picks');
    await user.click(screen.getByRole('button', { name: 'Add section' }));
    expect(await screen.findByText('Choose at least one game.')).toBeTruthy();
    expect(api.createSection).not.toHaveBeenCalled();

    await chooseGames(user, ['Puzzle Box', 'Car Racing']);
    await user.click(screen.getByRole('button', { name: 'Add section' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(api.createSection).toHaveBeenCalledWith({
      title: 'Racing picks',
      type: 'MANUAL',
      settings: { limit: 12 },
      isVisible: true,
    });
    expect(api.replaceSectionGames).toHaveBeenCalledWith('new-section', {
      gameIds: ['puzzle-box', 'car-racing'],
      updatedAt: UPDATED_AT,
    });
  });

  it('shows the fields of the chosen type, and the games only when hand-picked', async () => {
    const user = renderDialog(null);
    await user.selectOptions(typeSelect(), 'TRENDING');
    expect(screen.getByRole('group', { name: 'Where the games come from' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^How many games/).value).toBe('28');
    expect(screen.getByLabelText<HTMLInputElement>('Large tiles').value).toBe('1, 12');
    expect(screen.getByLabelText('Category chips beside the title')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose games…' })).toBeNull();

    await user.click(screen.getByLabelText(/^Hand-picked/));
    expect(screen.getByRole('button', { name: 'Choose games…' })).toBeTruthy();

    await user.selectOptions(typeSelect(), 'CATEGORY');
    expect(screen.queryByRole('group', { name: 'Where the games come from' })).toBeNull();
    expect(await screen.findByRole('option', { name: 'Choose a category' })).toBeTruthy();
    expect(screen.queryByLabelText('Large tiles')).toBeNull();

    await user.selectOptions(typeSelect(), 'PROMO_BANNER');
    expect(screen.getByLabelText(/^Headline/)).toBeTruthy();
    expect(screen.getByLabelText(/^Link text/)).toBeTruthy();
    expect(screen.queryByLabelText(/^How many games/)).toBeNull();

    await user.selectOptions(typeSelect(), 'RECENTLY_PLAYED');
    expect(screen.getByText(/fills this section for each visitor/)).toBeTruthy();
    expect(screen.getByLabelText(/^Most games shown/)).toBeTruthy();
  });

  it('checks the settings against the type before saving', async () => {
    const user = renderDialog(null);
    await user.type(screen.getByLabelText(/^Title/), 'Racing');
    await user.selectOptions(typeSelect(), 'CATEGORY');
    const limit = screen.getByLabelText(/^How many games/);
    await user.clear(limit);
    await user.type(limit, '60');
    await user.click(screen.getByRole('button', { name: 'Add section' }));
    expect(await screen.findByText('Choose a category.')).toBeTruthy();
    expect(screen.getByText('Use 48 or less.')).toBeTruthy();
    expect(api.createSection).not.toHaveBeenCalled();
  });

  it('saves only what changed, with the updatedAt it read, then the games', async () => {
    const onClose = vi.fn<() => void>();
    const section = sampleSection({
      id: 'featured',
      title: 'Featured',
      type: 'FEATURED',
      settings: { source: 'MANUAL', limit: 5, label: 'Game of the week' },
      games: [sampleSectionGame({ id: 'car-racing', title: 'Car Racing' })],
      updatedAt: UPDATED_AT,
    });
    const user = renderDialog(section, onClose);
    const limit = screen.getByLabelText(/^How many games/);
    await user.clear(limit);
    await user.type(limit, '7');
    await user.click(screen.getByRole('button', { name: 'Remove Car Racing' }));
    await chooseGames(user, ['Puzzle Box']);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(api.updateSection).toHaveBeenCalledWith('featured', {
      settings: { source: 'MANUAL', limit: 7, label: 'Game of the week' },
      updatedAt: UPDATED_AT,
    });
    expect(api.replaceSectionGames).toHaveBeenCalledWith('featured', {
      gameIds: ['puzzle-box'],
      updatedAt: SAVED_AT,
    });
  });

  it('sends only the games when nothing else changed', async () => {
    const section = sampleSection({
      id: 'picks',
      title: 'Picks',
      type: 'MANUAL',
      settings: { limit: 12 },
      games: [sampleSectionGame({ id: 'car-racing', title: 'Car Racing' })],
      updatedAt: UPDATED_AT,
    });
    const user = renderDialog(section);
    await chooseGames(user, ['Puzzle Box']);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.replaceSectionGames).toHaveBeenCalledWith('picks', {
        gameIds: ['car-racing', 'puzzle-box'],
        updatedAt: UPDATED_AT,
      });
    });
    expect(api.updateSection).not.toHaveBeenCalled();
  });

  it('puts a settings error from the API on its field', async () => {
    api.updateSection.mockRejectedValueOnce(
      new ApiError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Check the fields.',
        requestId: 'r-1',
        details: [{ path: 'body.settings.label', message: 'Not allowed here.' }],
      }),
    );
    const section = sampleSection({
      id: 'featured',
      title: 'Featured',
      type: 'FEATURED',
      settings: { source: 'AUTOMATIC', limit: 5, label: 'Game of the week' },
      updatedAt: UPDATED_AT,
    });
    const user = renderDialog(section);
    const label = screen.getByLabelText('Line above the hero’s title');
    await user.clear(label);
    await user.type(label, 'Pick of the day');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Not allowed here.')).toBeTruthy();
  });
});
