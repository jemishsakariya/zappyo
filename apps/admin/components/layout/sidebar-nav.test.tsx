import { act, screen, waitFor, within } from '@testing-library/react';
import type { InboxCounts, PermissionKey } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { SidebarNav } from './sidebar-nav';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string) => Promise<InboxCounts>>(),
  setCsrfToken: vi.fn(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const INBOXES: PermissionKey[] = ['dashboard.view', 'contact.manage', 'reports.manage'];

function sidebar(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Main' });
}

beforeEach(() => {
  memoryRouter.reset('/');
  client.get.mockReset();
});

describe('the sidebar counts (P6-AD-08)', () => {
  it('shows a count after an item with work waiting, and none at zero', async () => {
    client.get.mockResolvedValue({
      submissionsPendingReview: null,
      contactOpen: 3,
      gameReportsOpen: 0,
    });
    renderInPanel(<SidebarNav />, { permissions: INBOXES });
    const contact = within(sidebar()).getByRole('link', { name: /^Contact messages/ });
    await waitFor(() => {
      expect(textOf(contact)).toBe('Contact messages3 (3 waiting)');
    });
    // The browser puts a space between the label and the badge; jsdom joins them.
    const named = within(sidebar()).getByRole('link', {
      name: /^Contact messages ?\(3 waiting\)$/,
    });
    expect(named).toBe(contact);
    expect(attributeOf(contact, 'title')).toBe('Contact messages (3 waiting)');
    const reports = within(sidebar()).getByRole('link', { name: /^Game reports/ });
    expect(textOf(reports)).toBe('Game reports');
  });

  it('shows "99+" past 99', async () => {
    client.get.mockResolvedValue({
      submissionsPendingReview: null,
      contactOpen: 120,
      gameReportsOpen: 0,
    });
    renderInPanel(<SidebarNav />, { permissions: INBOXES });
    const contact = within(sidebar()).getByRole('link', { name: /^Contact messages/ });
    await waitFor(() => {
      expect(textOf(contact)).toContain('99+');
    });
  });

  it('does not ask for the counts without a counted list, so nothing is shown', () => {
    renderInPanel(<SidebarNav />, { permissions: ['dashboard.view', 'pages.manage'] });
    expect(within(sidebar()).getByRole('link', { name: 'Pages' })).toBeDefined();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('reads the counts again on a page change', async () => {
    client.get.mockResolvedValue({
      submissionsPendingReview: null,
      contactOpen: 1,
      gameReportsOpen: 1,
    });
    renderInPanel(<SidebarNav />, { permissions: INBOXES });
    await waitFor(() => {
      expect(client.get).toHaveBeenCalledTimes(1);
    });
    act(() => {
      memoryRouter.push('/inbox/contact');
    });
    await waitFor(() => {
      expect(client.get).toHaveBeenCalledTimes(2);
    });
  });
});
