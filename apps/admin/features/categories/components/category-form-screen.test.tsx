import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import type { AdminCategory, MediaAssetSummary, UpdateCategoryBody } from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MediaFieldProps } from '@/components/pickers/media-picker';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { onePage } from '@/test/blog-samples';
import { sampleSeoMetadata } from '@/test/seo-samples';
import { sampleCategory } from '@/test/category-samples';
import { memoryRouter } from '@/test/memory-router';
import { createQueryClient } from '@/services/query-client';

import type { NewCategoryBody } from '../api/categories.api';
import { categoryKeys } from '../api/categories.queries';
import { EditCategoryScreen, NewCategoryScreen } from './category-form-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listCategories: vi.fn<() => Promise<AdminCategory[]>>(),
  getCategory: vi.fn<(id: string) => Promise<AdminCategory>>(),
  createCategory: vi.fn<(body: NewCategoryBody) => Promise<AdminCategory>>(),
  updateCategory: vi.fn<(id: string, body: UpdateCategoryBody) => Promise<AdminCategory>>(),
  reorderCategories: vi.fn(),
}));
vi.mock('../api/categories.api', () => api);

// The SEO card reads its own route (tested with the card): here, a page with no SEO fields yet.
const seoApi = vi.hoisted(() => ({ getSeoMetadata: vi.fn(), saveSeoMetadata: vi.fn() }));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

// The FAQ section reads its own route (tested with the section): here, a category with no FAQs yet.
const faqsApi = vi.hoisted(() => ({ listFaqGroups: vi.fn(), createFaqGroup: vi.fn() }));
vi.mock('@/features/faqs/api/faqs.api', () => faqsApi);

const PICKED: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-0000000000aa',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/aa/512.webp',
  width: 512,
  height: 512,
  altText: 'A red car',
};

// The real picker and editor are tested on their own; here plain stand-ins hold the values.
vi.mock('@/components/pickers/media-picker', () => ({
  MediaField: ({ label, value, onChange, error }: MediaFieldProps): JSX.Element => (
    <div role="group" aria-label={label}>
      <span>{value === null ? 'No file' : value.altText}</span>
      <button
        type="button"
        onClick={() => {
          onChange(PICKED);
        }}
      >
        Choose {label}
      </button>
      <button
        type="button"
        onClick={() => {
          onChange(null);
        }}
      >
        Remove {label}
      </button>
      {error === undefined ? null : <p>{error}</p>}
    </div>
  ),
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

const ID = {
  action: '01900000-0000-7000-8000-000000000001',
  shooter: '01900000-0000-7000-8000-000000000002',
  sniper: '01900000-0000-7000-8000-000000000003',
  puzzle: '01900000-0000-7000-8000-000000000004',
};

/** Action (Shooter (Sniper)), Puzzle. Sniper is on the last level. */
function tree(): AdminCategory[] {
  return [
    sampleCategory({ id: ID.action, slug: 'action', name: 'Action' }),
    sampleCategory({
      id: ID.shooter,
      slug: 'shooter',
      name: 'Shooter',
      parentId: ID.action,
      depth: 2,
    }),
    sampleCategory({
      id: ID.sniper,
      slug: 'sniper',
      name: 'Sniper',
      parentId: ID.shooter,
      depth: 3,
    }),
    sampleCategory({ id: ID.puzzle, slug: 'puzzle', name: 'Puzzle', sortOrder: 1 }),
  ];
}

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-9' });
}

/** The labels of the parent choices, without the empty one. */
async function parentChoices(): Promise<string[]> {
  const select = await screen.findByLabelText('Parent');
  return within(select)
    .getAllByRole('option')
    .map((option) => option.textContent ?? '')
    .slice(1);
}

function renderNew(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<NewCategoryScreen />, { permissions: ['categories.manage'] });
}

function renderEdit(id: string): ReturnType<typeof renderInPanel> {
  return renderInPanel(<EditCategoryScreen categoryId={id} />, {
    permissions: ['categories.manage'],
  });
}

beforeEach(() => {
  seoApi.getSeoMetadata
    .mockReset()
    .mockResolvedValue(sampleSeoMetadata({ entityType: 'category' }));
  faqsApi.listFaqGroups.mockReset().mockResolvedValue(onePage([]));
  memoryRouter.reset('/categories/new');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.listCategories.mockResolvedValue(tree());
});

describe('a new category', () => {
  it('makes the slug from the name, checks the fields, creates it and opens it', async () => {
    const created = sampleCategory({
      id: '01900000-0000-7000-8000-000000000099',
      name: 'Car Racing',
    });
    api.createCategory.mockResolvedValue(created);
    const user = renderNew();
    expect(screen.getByRole('heading', { level: 1, name: 'New category' })).toBeDefined();
    const create = screen.getByRole('button', { name: 'Create category' });

    const name = screen.getByLabelText('Name (required)');
    await user.type(name, 'Car Racing!');
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'car-racing');

    // Something else changed, so the form can be sent with an empty name.
    await user.clear(name);
    await user.click(screen.getByRole('checkbox', { name: 'Featured' }));
    await user.click(create);
    expect(await screen.findAllByText('Must not be empty.')).toHaveLength(2);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(api.createCategory).not.toHaveBeenCalled();

    await user.type(name, 'Car Racing');
    await user.selectOptions(await screen.findByLabelText('Parent'), 'Puzzle');
    await user.type(screen.getByLabelText('Description'), '<p>Fast cars.</p>');
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    await user.click(create);

    await waitFor(() => {
      expect(api.createCategory).toHaveBeenCalledWith({
        name: 'Car Racing',
        slug: 'car-racing',
        parentId: ID.puzzle,
        descriptionHtml: '<p>Fast cars.</p>',
        iconMediaId: PICKED.id,
        bannerMediaId: null,
        isVisible: true,
        isFeatured: true,
      });
    });
    expect(memoryRouter.push).toHaveBeenCalledWith(`/categories/${created.id}`);
    expect(await screen.findByText('Category created')).toBeDefined();
  });

  it('refuses a slug that is not a slug, before sending anything', async () => {
    const user = renderNew();
    await user.type(screen.getByLabelText('Name (required)'), 'Racing');
    const slug = screen.getByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'Racing Games');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    expect(
      await screen.findByText(
        'Use lowercase letters and digits, with single hyphens between words.',
      ),
    ).toBeDefined();
    expect(api.createCategory).not.toHaveBeenCalled();
  });

  it('puts a slug another category uses on the slug field', async () => {
    api.createCategory.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another category already uses this slug.'),
    );
    const user = renderNew();
    await user.type(screen.getByLabelText('Name (required)'), 'Action');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText('Another category already uses this slug.')).toBeDefined();
    expect(screen.getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBe('true');
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });

  it('offers as parents every category above the last level, by path', async () => {
    renderNew();
    expect(await parentChoices()).toEqual(['Action', 'Action / Shooter', 'Puzzle']);
    expect(within(screen.getByLabelText('Parent')).getAllByRole('option')[0]?.textContent).toBe(
      'None (a top-level category)',
    );
  });

  it('says when the parents could not load, and tries again', async () => {
    api.listCategories.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR', 'Boom'));
    const user = renderNew();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await parentChoices()).toEqual(['Action', 'Action / Shooter', 'Puzzle']);
  });
});

describe('editing a category', () => {
  it('links to the category on the website only while it is visible', async () => {
    api.getCategory.mockResolvedValue(tree()[1] ?? sampleCategory());
    renderEdit(ID.shooter);
    const view = await screen.findByRole('link', { name: 'View on site (opens in a new tab)' });
    expect(view.getAttribute('href')).toBe('https://site.example.test/category/shooter');
    expect(view.getAttribute('target')).toBe('_blank');
    cleanup();

    api.getCategory.mockResolvedValue({ ...(tree()[1] ?? sampleCategory()), isVisible: false });
    renderEdit(ID.shooter);
    await screen.findByRole('heading', { level: 1, name: 'Shooter' });
    expect(screen.queryByRole('link', { name: /View on site/ })).toBeNull();
  });

  it('warns that the old address will redirect when a visible category’s slug changes (P4-AD-04)', async () => {
    api.getCategory.mockResolvedValue(tree()[1] ?? sampleCategory());
    const user = renderEdit(ID.shooter);
    const slug = await screen.findByLabelText('Slug (required)');
    expect(screen.queryByText(/the old address redirects to it/)).toBeNull();
    await user.type(slug, '-games');
    expect(screen.getByText(/the old address redirects to it/)).toBeDefined();
    cleanup();

    api.getCategory.mockResolvedValue({ ...(tree()[1] ?? sampleCategory()), isVisible: false });
    const second = renderEdit(ID.shooter);
    await second.type(await screen.findByLabelText('Slug (required)'), '-games');
    expect(screen.queryByText(/the old address redirects to it/)).toBeNull();
  });

  it('shows the category’s SEO fields under its form (P4-AD-02)', async () => {
    api.getCategory.mockResolvedValue(tree()[1] ?? sampleCategory());
    renderEdit(ID.shooter);
    const seo = await screen.findByRole('form', { name: 'Search engines and sharing' });
    expect(
      within(seo).getByRole('switch', { name: 'Search engines may list this page' }),
    ).toBeDefined();
    expect(seoApi.getSeoMetadata).toHaveBeenCalledWith('category', ID.shooter, expect.anything());
  });

  it('shows the category’s FAQs under its form, editable with categories.manage (P4-AD-15)', async () => {
    api.getCategory.mockResolvedValue(tree()[1] ?? sampleCategory());
    renderEdit(ID.shooter);
    const faqs = await screen.findByRole('region', { name: 'FAQs' });
    expect(
      await within(faqs).findByText('This category has no FAQs yet. Its page shows none.'),
    ).toBeDefined();
    expect(within(faqs).getByRole('button', { name: 'Add an FAQ group' })).toBeDefined();
    expect(faqsApi.listFaqGroups.mock.lastCall?.[0]).toHaveProperty('categoryId', ID.shooter);
  });

  it('shows the category, and never offers itself or its subcategories as its parent', async () => {
    api.getCategory.mockResolvedValue(tree()[1] ?? sampleCategory());
    renderEdit(ID.shooter);
    expect(screen.getByText('Loading the category')).toBeDefined();
    expect(await screen.findByRole('heading', { level: 1, name: 'Shooter' })).toBeDefined();
    expect(screen.getByText('/category/shooter')).toBeDefined();
    expect(screen.getByText('Visible')).toBeDefined();
    expect(screen.getByLabelText('Name (required)')).toHaveProperty('value', 'Shooter');
    // Shooter has a level under it, so it may go only under a top-level category.
    expect(await parentChoices()).toEqual(['Action', 'Puzzle']);
    expect(screen.getByLabelText('Parent')).toHaveProperty('value', ID.action);
    expect(api.getCategory).toHaveBeenCalledWith(ID.shooter, expect.any(AbortSignal));
  });

  it('saves the fields with the loaded updatedAt, and sends the parent only when it changes', async () => {
    const shooter = tree()[1] ?? sampleCategory();
    api.getCategory.mockResolvedValue(shooter);
    api.updateCategory.mockImplementation((id, body) =>
      Promise.resolve({
        ...shooter,
        name: body.name ?? shooter.name,
        parentId: body.parentId === undefined ? shooter.parentId : body.parentId,
        updatedAt:
          body.parentId === undefined ? '2026-12-01T10:00:00.000Z' : '2026-12-02T10:00:00.000Z',
      }),
    );
    const user = renderEdit(ID.shooter);
    const name = await screen.findByLabelText('Name (required)');
    await user.clear(name);
    await user.type(name, 'Shooting');
    // The slug was made from the name, so it follows.
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'shooting');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateCategory).toHaveBeenCalledWith(ID.shooter, {
        name: 'Shooting',
        slug: 'shooting',
        descriptionHtml: '',
        iconMediaId: null,
        bannerMediaId: null,
        isVisible: true,
        isFeatured: false,
        updatedAt: shooter.updatedAt,
      });
    });
    expect(
      await screen.findByText('Category saved. The website updates within a few seconds.'),
    ).toBeDefined();

    await user.selectOptions(await screen.findByLabelText('Parent'), 'Puzzle');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateCategory).toHaveBeenLastCalledWith(
        ID.shooter,
        expect.objectContaining({ parentId: ID.puzzle, updatedAt: '2026-12-01T10:00:00.000Z' }),
      );
    });
  });

  it('shows the chosen icon and sends null once it is removed', async () => {
    const puzzle = { ...(tree()[3] ?? sampleCategory()), iconMediaId: PICKED.id, icon: PICKED };
    api.getCategory.mockResolvedValue(puzzle);
    api.updateCategory.mockResolvedValue({ ...puzzle, iconMediaId: null, icon: null });
    const user = renderEdit(ID.puzzle);
    const icon = await screen.findByRole('group', { name: 'Icon' });
    expect(within(icon).getByText('A red car')).toBeDefined();
    expect(
      within(screen.getByRole('group', { name: 'Banner' })).getByText('No file'),
    ).toBeDefined();

    await user.click(within(icon).getByRole('button', { name: 'Remove Icon' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateCategory).toHaveBeenCalledWith(
        ID.puzzle,
        expect.objectContaining({ iconMediaId: null, bannerMediaId: null }),
      );
    });
  });

  it('puts a slug another category uses on the slug field', async () => {
    api.getCategory.mockResolvedValue(tree()[3] ?? sampleCategory());
    api.updateCategory.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another category already uses this slug.'),
    );
    const user = renderEdit(ID.puzzle);
    const slug = await screen.findByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'action');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Another category already uses this slug.')).toBeDefined();
    expect(slug.getAttribute('aria-invalid')).toBe('true');
  });

  it('says when the category does not exist', async () => {
    api.getCategory.mockRejectedValue(apiError(404, 'NOT_FOUND', 'This category does not exist.'));
    renderEdit(ID.puzzle);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This category does not exist' }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('says when the category could not load, and tries again', async () => {
    api.getCategory.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR', 'Boom'));
    api.getCategory.mockResolvedValue({ ...(tree()[3] ?? sampleCategory()), isVisible: false });
    const user = renderEdit(ID.puzzle);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Puzzle' })).toBeDefined();
    expect(screen.getByText('Hidden')).toBeDefined();
  });

  it('after someone else saved it, loads the latest version into the form', async () => {
    const puzzle = tree()[3] ?? sampleCategory();
    api.getCategory.mockResolvedValueOnce(puzzle);
    api.getCategory.mockResolvedValue({
      ...puzzle,
      name: 'Puzzles',
      updatedAt: '2026-12-03T10:00:00.000Z',
    });
    api.updateCategory.mockRejectedValue(
      apiError(409, 'STALE_UPDATE', 'Someone else changed this category. Reload and try again.'),
    );
    const user = renderEdit(ID.puzzle);
    await user.type(await screen.findByLabelText('Name (required)'), ' X');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Name (required)')).toHaveProperty('value', 'Puzzles');
    });
  });

  it('saves against the version it loaded, even when a newer one arrives in the background', async () => {
    const puzzle = tree()[3] ?? sampleCategory();
    api.getCategory.mockResolvedValue(puzzle);
    api.updateCategory.mockResolvedValue(puzzle);
    const client = createQueryClient();
    const user = renderInPanel(<EditCategoryScreen categoryId={ID.puzzle} />, {
      permissions: ['categories.manage'],
      client,
    });
    const name = await screen.findByLabelText('Name (required)');
    // Someone else's save, brought in by a refetch: the form keeps what it started from.
    act(() => {
      client.setQueryData(categoryKeys.detail(ID.puzzle), {
        ...puzzle,
        updatedAt: '2026-12-03T10:00:00.000Z',
      });
    });
    await user.type(name, ' X');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateCategory).toHaveBeenCalledWith(
        ID.puzzle,
        expect.objectContaining({ updatedAt: puzzle.updatedAt }),
      );
    });
  });
});
