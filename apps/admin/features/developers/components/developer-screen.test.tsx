import { screen, waitFor, within } from '@testing-library/react';
import type { AdminDeveloper, UpdateDeveloperBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleDeveloper } from '@/test/developer-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import type { PermissionKey } from '@zappyo/validation';

import { DeveloperScreen } from './developer-screen';

const api = vi.hoisted(() => ({
  listDevelopers: vi.fn(),
  getDeveloper: vi.fn<(id: string) => Promise<AdminDeveloper>>(),
  updateDeveloper: vi.fn<(id: string, body: UpdateDeveloperBody) => Promise<AdminDeveloper>>(),
}));
vi.mock('../api/developers.api', () => api);

const SAVED_AT = '2026-12-16T10:00:00.000Z';

function renderScreen(
  permissions: readonly PermissionKey[] = ['submissions.view', 'submissions.review'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<DeveloperScreen developerId="developer-1" />, { permissions });
}

function sectionOf(name: RegExp | string): HTMLElement {
  return screen.getByRole('region', { name });
}

beforeEach(() => {
  toast.clear();
  api.getDeveloper.mockReset().mockResolvedValue(sampleDeveloper());
  api.updateDeveloper
    .mockReset()
    .mockImplementation((_id, body) =>
      Promise.resolve(
        sampleDeveloper({ internalNotes: body.internalNotes ?? '', updatedAt: SAVED_AT }),
      ),
    );
});

describe('the developer page', () => {
  it('shows a loading state, then who the developer is', async () => {
    renderScreen();
    expect(screen.getByText('Loading the developer')).toBeDefined();
    expect(await screen.findByRole('heading', { level: 1, name: 'Pixel Forge' })).toBeDefined();
    const details = sectionOf('Details');
    expect(textOf(details)).toContain('Ana Pixel');
    expect(textOf(details)).toContain('ana@pixelforge.test');
    expect(textOf(details)).toContain('2 Nov 2026');
    expect(textOf(details)).toContain('https://pixelforge.test');
    const website = within(details).getByRole('link', {
      name: 'Open the developer’s website in a new tab',
    });
    expect(attributeOf(website, 'href')).toBe('https://pixelforge.test');
    expect(attributeOf(website, 'rel')).toBe('noopener noreferrer nofollow');
    expect(attributeOf(website, 'target')).toBe('_blank');
    expect(screen.getAllByText('Verified').length).toBeGreaterThan(0);
  });

  it('lists the submissions with their status and the games linking to the editor', async () => {
    renderScreen();
    await screen.findByRole('heading', { level: 1, name: 'Pixel Forge' });
    const submissions = screen.getByRole('list', { name: 'Submissions' });
    expect(within(submissions).getAllByRole('listitem').map(textOf)).toEqual([
      'Rocket RunNeeds review14 Dec 2026',
      'Moon MinerConverted to draft2 Nov 2026',
    ]);
    const submission = within(submissions).getByRole('link', { name: 'Rocket Run' });
    expect(attributeOf(submission, 'href')).toBe('/submissions/submission-2');
    expect(textOf(sectionOf(/^Submissions/))).toContain('Submissions (2 submissions)');
    const games = screen.getByRole('list', { name: 'Games' });
    const game = within(games).getByRole('link', { name: 'Moon Miner' });
    expect(attributeOf(game, 'href')).toBe('/games/game-1');
    expect(textOf(games)).toContain('Draft');
    expect(textOf(sectionOf(/^Games/))).toContain('Games (1 game)');
  });

  it('says when there are no submissions, games or notes', async () => {
    api.getDeveloper.mockResolvedValue(
      sampleDeveloper({
        submissions: [],
        games: [],
        internalNotes: '',
        submissionsCount: 0,
        gamesCount: 0,
      }),
    );
    renderScreen(['submissions.view']);
    await screen.findByRole('heading', { level: 1, name: 'Pixel Forge' });
    expect(screen.getByText('No submissions.')).toBeDefined();
    expect(screen.getByText(/^No games yet/)).toBeDefined();
    expect(screen.getByText('No notes yet.')).toBeDefined();
  });

  it('saves the internal notes with the loaded updatedAt', async () => {
    const user = renderScreen();
    await screen.findByRole('heading', { level: 1, name: 'Pixel Forge' });
    const form = screen.getByRole('form', { name: 'Internal notes' });
    const notes = within(form).getByRole('textbox', { name: /Internal notes/ });
    await user.clear(notes);
    await user.type(notes, 'Asked for a smaller zip.');
    await user.click(within(form).getByRole('button', { name: 'Save notes' }));
    await waitFor(() => {
      expect(api.updateDeveloper).toHaveBeenCalledWith('developer-1', {
        internalNotes: 'Asked for a smaller zip.',
        updatedAt: '2026-12-14T09:00:00.000Z',
      });
    });
    expect(await screen.findByText('Notes saved')).toBeDefined();
  });

  it('shows the notes as plain text, with no form, without submissions.review', async () => {
    renderScreen(['submissions.view']);
    await screen.findByRole('heading', { level: 1, name: 'Pixel Forge' });
    expect(screen.queryByRole('form', { name: 'Internal notes' })).toBeNull();
    const notes = sectionOf('Internal notes');
    expect(textOf(notes)).toContain('Fast to answer. <b>Prefers</b> email.');
    expect(notes.querySelector('b')).toBeNull();
  });

  it('says the developer does not exist for an unknown id', async () => {
    api.getDeveloper.mockRejectedValue(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: 'req-5' }),
    );
    renderScreen();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This developer does not exist' }),
    ).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.getDeveloper.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-6' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load this developer')).toBeDefined();
    expect(screen.getByText(/req-6/)).toBeDefined();
  });
});
