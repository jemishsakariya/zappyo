import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminHomepageSection,
  HomepageSectionTypeInfo,
  UpdateHomepageSectionBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleSection, sampleSections, sampleSectionTypes } from '@/test/homepage-samples';

import { HomepageScreen } from './homepage-screen';

const api = vi.hoisted(() => ({
  listSections: vi.fn<() => Promise<AdminHomepageSection[]>>(),
  listSectionTypes: vi.fn<() => Promise<HomepageSectionTypeInfo[]>>(),
  createSection: vi.fn<() => Promise<AdminHomepageSection>>(),
  updateSection:
    vi.fn<(id: string, body: UpdateHomepageSectionBody) => Promise<AdminHomepageSection>>(),
  reorderSections: vi.fn<(ids: readonly string[]) => Promise<AdminHomepageSection[]>>(),
  replaceSectionGames: vi.fn<() => Promise<AdminHomepageSection>>(),
  deleteSection: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/homepage.api', () => api);

/** The sections the mocked API holds; changes write to it. */
let stored: AdminHomepageSection[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<HomepageScreen />, { permissions: ['homepage.manage', 'games.view'] });
}

function toasts(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

/** The titles in the list, top to bottom. */
function shownTitles(): string[] {
  const list = screen.getByRole('list', { name: 'Homepage sections' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[1]?.textContent ?? '');
}

async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  title: string,
  action: string,
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${title}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
}

beforeEach(() => {
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  stored = sampleSections();
  api.listSections.mockImplementation(() => Promise.resolve(stored));
  api.listSectionTypes.mockResolvedValue(sampleSectionTypes());
  api.reorderSections.mockImplementation((ids) => {
    stored = ids.flatMap((id) => stored.find((section) => section.id === id) ?? []);
    return Promise.resolve(stored);
  });
  api.updateSection.mockImplementation((id, body) => {
    stored = stored.map((section) =>
      section.id === id
        ? {
            ...section,
            isVisible: body.isVisible ?? section.isVisible,
            updatedAt: '2026-12-03T10:00:00.000Z',
          }
        : section,
    );
    const changed = stored.find((section) => section.id === id);
    return changed === undefined ? Promise.reject(new Error('gone')) : Promise.resolve(changed);
  });
  api.deleteSection.mockImplementation((id) => {
    stored = stored.filter((section) => section.id !== id);
    return Promise.resolve();
  });
});

describe('the homepage screen', () => {
  it('shows a skeleton, then every section in order with its summary and switch', async () => {
    renderScreen();
    expect(screen.getByText('Loading the homepage sections')).toBeTruthy();
    await screen.findByRole('list', { name: 'Homepage sections' });
    expect(shownTitles()).toEqual(['Featured', 'Trending now', 'Make games?']);
    expect(screen.getByText('Featured · hand-picked · 1 of 5 games')).toBeTruthy();
    expect(screen.getByText('Trending · automatic · 28 games')).toBeTruthy();
    expect(screen.getByText('For game developers')).toBeTruthy();
    expect(
      screen
        .getByRole('switch', { name: 'Show Make games? on the homepage' })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(
      screen
        .getByRole('switch', { name: 'Show Trending now on the homepage' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('says when the homepage has no sections, with a way to add the first', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('The homepage has no sections')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'New section' })).toHaveLength(2);
  });

  it('shows the error with Try again, which loads the list', async () => {
    api.listSections.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'r-1' }),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByRole('list', { name: 'Homepage sections' });
    expect(shownTitles()).toHaveLength(3);
  });

  it('saves a new order from the row menu, every section once', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Featured', 'Move down');
    await waitFor(() => {
      expect(api.reorderSections).toHaveBeenCalledWith(['trending', 'featured', 'developer-cta']);
    });
    await waitFor(() => {
      expect(shownTitles()).toEqual(['Trending now', 'Featured', 'Make games?']);
    });
    expect(toasts('success')).toContain('Order saved');
  });

  it('puts the old order back when the save is refused', async () => {
    api.reorderSections.mockRejectedValueOnce(
      new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Bad.', requestId: 'r-2' }),
    );
    const user = renderScreen();
    await pickFromMenu(user, 'Featured', 'Move down');
    await waitFor(() => {
      expect(toasts('error')).toHaveLength(1);
    });
    expect(shownTitles()).toEqual(['Featured', 'Trending now', 'Make games?']);
  });

  it('shows or hides a section with its switch, sending the updatedAt it read', async () => {
    const user = renderScreen();
    await user.click(
      await screen.findByRole('switch', { name: 'Show Make games? on the homepage' }),
    );
    await waitFor(() => {
      expect(api.updateSection).toHaveBeenCalledWith('developer-cta', {
        isVisible: true,
        updatedAt: '2026-12-02T10:00:00.000Z',
      });
    });
    await waitFor(() => {
      expect(
        screen
          .getByRole('switch', { name: 'Show Make games? on the homepage' })
          .getAttribute('aria-checked'),
      ).toBe('true');
    });
    expect(toasts('success')).toContain(
      'Make games? is shown on the homepage. The website updates within a few seconds.',
    );
  });

  it('asks before deleting a section, and deletes it only when confirmed', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Trending now', 'Delete…');
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete "Trending now"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.deleteSection).not.toHaveBeenCalled();

    await pickFromMenu(user, 'Trending now', 'Delete…');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete section',
      }),
    );
    await waitFor(() => {
      expect(api.deleteSection).toHaveBeenCalledWith('trending');
    });
    await waitFor(() => {
      expect(shownTitles()).toEqual(['Featured', 'Make games?']);
    });
  });

  it('turns New section off once the homepage holds the most sections', async () => {
    stored = Array.from({ length: 40 }, (_, index) =>
      sampleSection({ id: `section-${String(index)}`, title: `Section ${String(index)}` }),
    );
    renderScreen();
    await screen.findByRole('list', { name: 'Homepage sections' });
    expect(screen.getByRole('button', { name: 'New section' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/holds at most 40 sections/)).toBeTruthy();
  });
});
