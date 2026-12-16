import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminFaqGroup,
  ListFaqGroupsQuery,
  PermissionKey,
  UpdateFaqBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { onePage } from '@/test/blog-samples';
import { GAME_ID, sampleGameFaqGroup } from '@/test/faq-samples';

import type { NewFaqGroupBody } from '../api/faqs.api';
import type { FaqOwner } from '../lib/group-form';

import { OwnerFaqsSection } from './owner-faqs-section';

const api = vi.hoisted(() => ({
  listFaqGroups: vi.fn<(params: ListFaqGroupsQuery) => Promise<ListResult<AdminFaqGroup>>>(),
  createFaqGroup: vi.fn<(body: NewFaqGroupBody) => Promise<AdminFaqGroup>>(),
  updateFaqGroup: vi.fn(),
  deleteFaqGroup: vi.fn(),
  createFaq: vi.fn(),
  updateFaq: vi.fn<(faqId: string, body: UpdateFaqBody) => Promise<AdminFaqGroup>>(),
  reorderFaqs: vi.fn(),
  deleteFaq: vi.fn(),
}));
vi.mock('../api/faqs.api', () => api);

// The section never reaches the rich-text editor unless a question is opened.
vi.mock('@/components/rich-text', () => ({ RichTextField: (): JSX.Element => <p>Answer</p> }));

const GAME: FaqOwner = { scope: 'GAME', id: GAME_ID, name: 'Pixel Racer' };
const CATEGORY_ID = '01900000-0000-7000-8000-000000000405';

function renderSection(
  permissions: readonly PermissionKey[],
  { owner = GAME, readOnly = false }: { owner?: FaqOwner; readOnly?: boolean } = {},
): ReturnType<typeof renderInPanel> {
  const hostPermission = owner.scope === 'GAME' ? 'games.edit' : 'categories.manage';
  return renderInPanel(
    <OwnerFaqsSection owner={owner} hostPermission={hostPermission} readOnly={readOnly} />,
    { permissions },
  );
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.listFaqGroups.mockResolvedValue(onePage([sampleGameFaqGroup({ isVisible: true })]));
});

describe('the FAQs of a game or category', () => {
  it('is left out without faqs.manage or the host’s edit permission', () => {
    renderSection(['games.view']);
    expect(screen.queryByRole('region', { name: 'FAQs' })).toBeNull();
    expect(api.listFaqGroups).not.toHaveBeenCalled();
  });

  it('edits the game’s groups with games.edit alone, and adds a group that belongs to the game', async () => {
    api.createFaqGroup.mockImplementation((body) =>
      Promise.resolve(sampleGameFaqGroup({ title: body.title, faqs: [] })),
    );
    const user = renderSection(['games.view', 'games.edit']);
    const card = await screen.findByRole('region', { name: 'Pixel Racer questions' });
    expect(api.listFaqGroups.mock.lastCall?.[0]).toEqual({
      page: 1,
      pageSize: 100,
      gameId: GAME_ID,
    });
    expect(
      within(card).getByRole('switch', { name: 'Show "How do I drift?" on the website' }),
    ).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Add an FAQ group' }));
    const dialog = await screen.findByRole('dialog', { name: 'New FAQ group' });
    expect(within(dialog).getByText('Shown on: Game FAQ · Pixel Racer.')).toBeDefined();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    await user.type(within(dialog).getByLabelText('Title (required)'), 'Pixel Racer FAQ');
    await user.click(within(dialog).getByRole('button', { name: 'Add group' }));
    await waitFor(() => {
      expect(api.createFaqGroup).toHaveBeenCalledWith({
        scope: 'GAME',
        gameId: GAME_ID,
        title: 'Pixel Racer FAQ',
        isVisible: true,
      });
    });
  });

  it('reads a category’s groups with faqs.manage alone', async () => {
    api.listFaqGroups.mockResolvedValue(onePage([]));
    renderSection(['faqs.manage'], {
      owner: { scope: 'CATEGORY', id: CATEGORY_ID, name: 'Racing' },
    });
    expect(
      await screen.findByText('This category has no FAQs yet. Its page shows none.'),
    ).toBeDefined();
    expect(api.listFaqGroups.mock.lastCall?.[0]).toEqual({
      page: 1,
      pageSize: 100,
      categoryId: CATEGORY_ID,
    });
  });

  it('only shows the questions of a game in the bin', async () => {
    renderSection(['games.view', 'games.edit'], { readOnly: true });
    const card = await screen.findByRole('region', { name: 'Pixel Racer questions' });
    expect(within(card).getByRole('button', { name: 'How do I drift?' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add an FAQ group' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Actions for/ })).toBeNull();
  });
});
