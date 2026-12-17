import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminCategory,
  AdminGame,
  AdminTag,
  PermissionKey,
  PublishCheck,
  UpdateGameBody,
} from '@zappyo/validation';
import type { QueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import type * as Catalogue from '@/components/pickers/catalogue';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategory } from '@/test/category-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';
import { sampleTag, tagPage } from '@/test/tag-samples';

import { gameKeys } from '../api/games.queries';
import {
  basicValuesOf,
  categoriesText,
  GameBasicFormSchema,
  GameBasicTab,
} from './game-basic-form';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  updateGame: vi.fn<(gameId: string, body: UpdateGameBody) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const pickers = vi.hoisted(() => ({
  readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>(),
  searchTags: vi.fn<(text: string) => Promise<ListResult<AdminTag>>>(),
}));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  ...pickers,
}));

// The real editor is tested on its own; here a plain text box holds the HTML.
vi.mock('@/components/rich-text', () => ({
  RichTextField: ({
    name,
    label,
    readOnly,
  }: {
    name: string;
    label: string;
    readOnly?: boolean;
  }): JSX.Element => {
    const { control } = useFormContext();
    const { field } = useController({ control, name });
    return (
      <label>
        {label}
        <textarea
          readOnly={readOnly}
          value={typeof field.value === 'string' ? field.value : ''}
          onChange={(event) => {
            field.onChange(event.target.value);
          }}
        />
      </label>
    );
  },
}));

const ID = {
  game: '01900000-0000-7000-8000-0000000000b1',
  racing: '01900000-0000-7000-8000-000000000001',
  karts: '01900000-0000-7000-8000-000000000002',
  puzzle: '01900000-0000-7000-8000-000000000003',
  fast: '01900000-0000-7000-8000-000000000011',
  cars: '01900000-0000-7000-8000-000000000012',
  speed: '01900000-0000-7000-8000-000000000013',
};

/** Racing (Karts), Puzzle. */
function tree(): AdminCategory[] {
  return [
    sampleCategory({ id: ID.racing, slug: 'racing', name: 'Racing' }),
    sampleCategory({ id: ID.karts, slug: 'karts', name: 'Karts', parentId: ID.racing }),
    sampleCategory({ id: ID.puzzle, slug: 'puzzle', name: 'Puzzle' }),
  ];
}

function tags(): AdminTag[] {
  return [
    sampleTag({ id: ID.fast, slug: 'fast', name: 'Fast' }),
    sampleTag({ id: ID.cars, slug: 'cars', name: 'Cars' }),
    sampleTag({ id: ID.speed, slug: 'speed', name: 'Speed' }),
  ];
}

const FILLED = sampleAdminGame({
  id: ID.game,
  shortDescription: 'Race the clock.',
  longDescriptionHtml: '<p>Three tracks.</p>',
  primaryCategoryId: ID.racing,
  categories: [{ id: ID.racing, slug: 'racing', name: 'Racing' }],
  tags: [{ id: ID.fast, slug: 'fast', name: 'Fast' }],
  developerName: 'Bolt Studio',
  developerWebsite: 'https://bolt.example.test',
  publisher: 'Bolt',
  releasedAt: '2026-11-20',
  language: 'en',
  ageClassification: 'ALL_AGES',
  licenseInfo: 'Licensed to Zappyo.',
  isLicenseConfirmed: true,
  updatedAt: '2026-12-01T10:00:00.000Z',
});

function apiError(status: number, code: ApiError['code'], message = 'No.'): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-3' });
}

const LIST_KEY = [...gameKeys.lists(), 'test'];

function renderTab(
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit'],
  client: QueryClient = createQueryClient(),
): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={ID.game}>
        <GameBasicTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions, client },
  );
}

function input(label: string): HTMLInputElement | HTMLTextAreaElement {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(`${label} is not a text box.`);
  }
  return element;
}

function checkbox(label: string): HTMLInputElement {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`${label} is not a checkbox.`);
  }
  return element;
}

function select(label: string): HTMLSelectElement {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error(`${label} is not a select.`);
  }
  return element;
}

/** The chosen categories by path, the primary one marked. */
function chosenCategories(): string[] {
  const primary = screen.queryByRole('group', { name: 'Primary category' });
  return primary === null
    ? []
    : within(primary)
        .getAllByRole('radio')
        .map((radio) => {
          const path = radio.closest('label')?.textContent ?? '';
          return radio instanceof HTMLInputElement && radio.checked ? `${path} (primary)` : path;
        });
}

function chosenTags(): string[] {
  const list = screen.queryByRole('list', { name: 'Chosen tags' });
  return list === null
    ? []
    : within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent ?? '');
}

/** Replaces a box's text in one paste, as typing every key of a long form is slow on a busy machine. */
async function fill(
  user: ReturnType<typeof renderInPanel>,
  box: HTMLElement,
  text: string,
): Promise<void> {
  await user.clear(box);
  await user.click(box);
  await user.paste(text);
}

async function openForm(): Promise<HTMLElement> {
  return screen.findByRole('form', { name: 'Basic' });
}

beforeEach(() => {
  memoryRouter.reset(`/games/${ID.game}/basic`);
  for (const mock of [...Object.values(api), ...Object.values(pickers)]) {
    mock.mockReset();
  }
  api.getGame.mockResolvedValue(FILLED);
  api.getPublishCheck.mockResolvedValue({ isReady: true, missing: [] });
  pickers.readCategoryTree.mockResolvedValue(tree());
  pickers.searchTags.mockImplementation((text) =>
    Promise.resolve(
      tagPage(tags(), {
        page: 1,
        pageSize: 11,
        sort: 'name',
        ...(text === '' ? {} : { q: text }),
      }),
    ),
  );
  toast.clear();
});

describe('the Basic tab', () => {
  it('shows every field of the game', async () => {
    renderTab();
    await openForm();
    expect(input('Title (required)').value).toBe('Car Racing');
    expect(input('Slug (required)').value).toBe('car-racing');
    expect(input('Short description').value).toBe('Race the clock.');
    expect(input('Long description').value).toBe('<p>Three tracks.</p>');
    expect(chosenCategories()).toEqual(['Racing (primary)']);
    expect(chosenTags()).toEqual(['Fast']);
    expect(input('Developer').value).toBe('Bolt Studio');
    expect(input("Developer's website").value).toBe('https://bolt.example.test');
    expect(input('Publisher').value).toBe('Bolt');
    expect(input('Release date').value).toBe('2026-11-20');
    expect(input('Language (required)').value).toBe('en');
    expect(select('Age classification (required)').value).toBe('ALL_AGES');
    expect(
      within(select('Age classification (required)'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All ages', 'Made for children', 'Teen', 'Mature']);
    expect(input('Licensing information').value).toBe('Licensed to Zappyo.');
    expect(checkbox('We have the right to distribute this game').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined();
  });

  it('saves every field, then shows the saved game in the form and the header', async () => {
    const saved: AdminGame = {
      ...FILLED,
      title: 'Kart Racing',
      slug: 'kart-racing',
      shortDescription: 'Race the karts.',
      longDescriptionHtml: '<p>Five tracks.</p>',
      primaryCategoryId: ID.karts,
      categories: [
        { id: ID.racing, slug: 'racing', name: 'Racing' },
        { id: ID.karts, slug: 'karts', name: 'Karts' },
      ],
      tags: [{ id: ID.cars, slug: 'cars', name: 'Cars' }],
      developerName: 'Kart Studio',
      developerWebsite: null,
      publisher: '',
      releasedAt: '2026-12-24',
      language: 'pt-BR',
      ageClassification: 'CHILD_DIRECTED',
      licenseInfo: 'Ours.',
      isLicenseConfirmed: false,
      updatedAt: '2026-12-02T10:00:00.000Z',
    };
    api.updateGame.mockResolvedValue(saved);
    const client = createQueryClient();
    client.setQueryData(LIST_KEY, {
      data: [],
      meta: { page: 1, pageSize: 24, total: 0, totalPages: 0 },
    });
    const user = renderTab(undefined, client);
    await openForm();

    await user.clear(input('Title (required)'));
    await user.type(input('Title (required)'), 'Kart Racing');
    // The slug was made from the title, so it follows it.
    expect(input('Slug (required)').value).toBe('kart-racing');
    await fill(user, input('Short description'), 'Race the karts.');
    await fill(user, input('Long description'), '<p>Five tracks.</p>');
    await user.selectOptions(await screen.findByLabelText('Add a category'), ID.karts);
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await user.click(screen.getByRole('radio', { name: 'Racing / Karts' }));
    await user.click(screen.getByRole('button', { name: 'Remove Fast' }));
    await user.type(screen.getByLabelText('Find a tag to add'), 'car');
    await user.click(await screen.findByRole('button', { name: 'Add Cars' }));
    await fill(user, input('Developer'), 'Kart Studio');
    await user.clear(input("Developer's website"));
    await user.clear(input('Publisher'));
    await fill(user, input('Release date'), '2026-12-24');
    await user.clear(input('Language (required)'));
    await user.type(input('Language (required)'), ' pt-BR ');
    await user.selectOptions(select('Age classification (required)'), 'CHILD_DIRECTED');
    await fill(user, input('Licensing information'), 'Ours.');
    await user.click(checkbox('We have the right to distribute this game'));
    api.getGame.mockResolvedValue(saved);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledOnce();
    });
    expect(api.updateGame).toHaveBeenCalledWith(ID.game, {
      title: 'Kart Racing',
      slug: 'kart-racing',
      shortDescription: 'Race the karts.',
      longDescriptionHtml: '<p>Five tracks.</p>',
      categoryIds: [ID.racing, ID.karts],
      primaryCategoryId: ID.karts,
      tagIds: [ID.cars],
      developerName: 'Kart Studio',
      developerWebsite: null,
      publisher: '',
      releasedAt: '2026-12-24',
      language: 'pt-BR',
      ageClassification: 'CHILD_DIRECTED',
      licenseInfo: 'Ours.',
      isLicenseConfirmed: false,
      updatedAt: '2026-12-01T10:00:00.000Z',
    });
    expect(await screen.findByText('Game saved')).toBeDefined();
    // The header reads the saved game from the cache, and the warning dots are read again.
    expect(screen.getByRole('heading', { level: 1, name: 'Kart Racing' })).toBeDefined();
    await waitFor(() => {
      expect(api.getPublishCheck).toHaveBeenCalledTimes(2);
    });
    expect(input('Language (required)').value).toBe('pt-BR');
    expect(input("Developer's website").value).toBe('');
    expect(chosenCategories()).toEqual(['Racing', 'Racing / Karts (primary)']);
    // The game table shows the change the next time it is opened.
    expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
  });

  it('makes the next save from the version it saved', async () => {
    api.updateGame.mockImplementation((_gameId, body) =>
      Promise.resolve({
        ...FILLED,
        publisher: body.publisher ?? FILLED.publisher,
        updatedAt: '2026-12-02T10:00:00.000Z',
      }),
    );
    const user = renderTab();
    await openForm();
    await user.type(input('Publisher'), ' Games');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Game saved')).toBeDefined();
    expect(api.updateGame.mock.lastCall?.[1].updatedAt).toBe('2026-12-01T10:00:00.000Z');

    await user.type(input('Publisher'), ' Co');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(api.updateGame.mock.lastCall?.[1]).toMatchObject({
      publisher: 'Bolt Games Co',
      updatedAt: '2026-12-02T10:00:00.000Z',
    });
  });

  it('refuses a website that is not https and a broken language code', async () => {
    const user = renderTab();
    await openForm();
    await user.clear(input("Developer's website"));
    await user.type(input("Developer's website"), 'http://bolt.example.test');
    await user.clear(input('Language (required)'));
    await user.type(input('Language (required)'), 'English');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use an https:// address.')).toBeDefined();
    expect(screen.getByText('Use a language code such as en or pt-BR.')).toBeDefined();
    expect(api.updateGame).not.toHaveBeenCalled();
  });

  it('asks for the primary category when a game has categories but none is primary', async () => {
    api.getGame.mockResolvedValue({ ...FILLED, primaryCategoryId: null });
    const user = renderTab();
    await openForm();
    expect(chosenCategories()).toEqual(['Racing']);
    await user.type(input('Publisher'), ' Games');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Choose the primary category.')).toBeDefined();
    expect(api.updateGame).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: 'Racing' }));
    expect(screen.queryByText('Choose the primary category.')).toBeNull();
  });

  it('warns that a new slug moves a published game, and only then', async () => {
    api.getGame.mockResolvedValue({ ...FILLED, status: 'PUBLISHED' });
    const user = renderTab();
    await openForm();
    const warning = /This is live on the website\. Saving a new slug moves it/;
    expect(screen.queryByText(warning)).toBeNull();
    await user.type(input('Slug (required)'), '-2');
    expect(screen.getByText(warning)).toBeDefined();
    await user.clear(input('Slug (required)'));
    await user.type(input('Slug (required)'), 'car-racing');
    expect(screen.queryByText(warning)).toBeNull();
  });

  it('gives no slug warning for a game that is not published', async () => {
    const user = renderTab();
    await openForm();
    await user.type(input('Slug (required)'), '-2');
    expect(screen.queryByText(/This is live on the website/)).toBeNull();
  });

  it('shows a slug another game uses on the slug field', async () => {
    api.updateGame.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another game already uses this slug.'),
    );
    const user = renderTab();
    await openForm();
    await user.clear(input('Slug (required)'));
    await user.type(input('Slug (required)'), 'space-run');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Another game already uses this slug.')).toBeDefined();
    expect(input('Slug (required)').getAttribute('aria-invalid')).toBe('true');
  });

  it('opens the stale dialog on 409, lists the changes by name, and loads the latest version', async () => {
    api.updateGame.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE', 'Changed meanwhile.'));
    // As in the panel, the loaded game stays fresh for a while: the reload must read it again anyway.
    const client = createQueryClient();
    client.setQueryDefaults(gameKeys.all, { staleTime: 60_000 });
    const user = renderTab(undefined, client);
    await openForm();
    await user.selectOptions(await screen.findByLabelText('Add a category'), ID.karts);
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await user.type(screen.getByLabelText('Find a tag to add'), 'speed');
    await user.click(await screen.findByRole('button', { name: 'Add Speed' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Racing (primary), Racing / Karts')).toBeDefined();
    expect(within(dialog).getByText('Fast, Speed')).toBeDefined();

    const latest: AdminGame = {
      ...FILLED,
      title: 'Car Racing Deluxe',
      updatedAt: '2026-12-03T10:00:00.000Z',
    };
    api.getGame.mockResolvedValue(latest);
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(input('Title (required)').value).toBe('Car Racing Deluxe');
    });
    expect(chosenTags()).toEqual(['Fast']);

    api.updateGame.mockResolvedValue({ ...latest, publisher: 'Bolt Games' });
    await user.type(input('Publisher'), ' Games');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(api.updateGame.mock.lastCall?.[1].updatedAt).toBe('2026-12-03T10:00:00.000Z');
  });

  it('shows the fields read only, with no Save, without the Edit games permission', async () => {
    renderTab(['games.view']);
    await openForm();
    await vi.waitFor(() => {
      expect(chosenCategories()).toEqual(['Racing (primary)']);
    });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    for (const label of [
      'Title (required)',
      'Slug (required)',
      'Short description',
      'Long description',
      'Developer',
      "Developer's website",
      'Publisher',
      'Release date',
      'Language (required)',
      'Licensing information',
    ]) {
      expect(input(label).readOnly, label).toBe(true);
    }
    expect(select('Age classification (required)').disabled).toBe(true);
    expect(checkbox('We have the right to distribute this game').disabled).toBe(true);
    expect(screen.queryByLabelText('Add a category')).toBeNull();
    expect(screen.queryByLabelText('Find a tag to add')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(pickers.searchTags).not.toHaveBeenCalled();
  });

  it('shows a game in the bin read only, even to an admin who may edit games', async () => {
    api.getGame.mockResolvedValue({
      ...FILLED,
      developerWebsite: null,
      releasedAt: null,
      deletedAt: '2026-12-05T10:00:00.000Z',
    });
    renderTab();
    await openForm();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(input('Title (required)').readOnly).toBe(true);
    // A value the game does not have shows as an empty box.
    expect(input("Developer's website").value).toBe('');
    expect(input('Release date').value).toBe('');
  });
});

describe('GameBasicFormSchema', () => {
  it('needs the primary category to be one of the chosen ones, and none when none is chosen', () => {
    const values = basicValuesOf(FILLED);
    expect(GameBasicFormSchema.safeParse(values).success).toBe(true);
    const outside = { ...values, categories: { ids: [ID.racing], primaryId: ID.puzzle } };
    expect(GameBasicFormSchema.safeParse(outside).error?.issues[0]).toMatchObject({
      path: ['categories'],
      message: 'Choose the primary category.',
    });
    const none = { ...values, categories: { ids: [], primaryId: ID.racing } };
    expect(GameBasicFormSchema.safeParse(none).success).toBe(false);
    expect(
      GameBasicFormSchema.safeParse({ ...values, categories: { ids: [], primaryId: null } })
        .success,
    ).toBe(true);
  });
});

describe('categoriesText', () => {
  it('names the chosen categories, the primary one marked, and any that are gone', () => {
    const names = new Map([
      [ID.racing, 'Racing'],
      [ID.karts, 'Racing / Karts'],
    ]);
    expect(
      categoriesText({ ids: [ID.racing, ID.karts, ID.puzzle], primaryId: ID.karts }, names),
    ).toBe('Racing, Racing / Karts (primary), A category that no longer exists');
    expect(categoriesText({ ids: [], primaryId: null }, names)).toBe('(empty)');
    expect(categoriesText('broken', names)).toBe('(empty)');
  });
});
