import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminContactSubmission,
  AdminContactSubmissionListItem,
  ListContactSubmissionsQuery,
  UpdateInboxItemBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { inboxPage, sampleContactMessage, sampleInboxEvent } from '@/test/inbox-samples';
import { memoryRouter } from '@/test/memory-router';

import { ContactInboxScreen } from './contact-inbox-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listContactSubmissions:
    vi.fn<
      (params: ListContactSubmissionsQuery) => Promise<ListResult<AdminContactSubmissionListItem>>
    >(),
  getContactSubmission: vi.fn<(id: string) => Promise<AdminContactSubmission>>(),
  updateContactSubmission:
    vi.fn<(id: string, body: UpdateInboxItemBody) => Promise<AdminContactSubmission>>(),
}));
vi.mock('../api/contact.api', () => api);

let stored: AdminContactSubmission[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<ContactInboxScreen />, { permissions: ['contact.manage'] });
}

async function rowOf(subject: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name: subject });
  const row = button.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${subject}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/inbox/contact');
  toast.clear();
  stored = [
    sampleContactMessage(),
    sampleContactMessage({
      id: 'message-2',
      subject: 'Advertise with you',
      name: 'Ben Brand',
      email: 'ben@example.test',
      inquiryType: 'ADVERTISING',
      inquiryTypeLabel: 'Advertising',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
    }),
    sampleContactMessage({ id: 'message-3', subject: 'Thanks!', status: 'RESOLVED' }),
  ];
  api.listContactSubmissions
    .mockReset()
    .mockImplementation((params) => Promise.resolve(inboxPage(stored, params)));
  api.getContactSubmission.mockReset().mockImplementation((id) => {
    const found = stored.find((message) => message.id === id);
    return found === undefined
      ? Promise.reject(
          new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: 'req-1' }),
        )
      : Promise.resolve(found);
  });
  api.updateContactSubmission.mockReset();
});

describe('the contact inbox table', () => {
  it('shows a loading state, then the open messages with sender, type, status and priority', async () => {
    renderScreen();
    expect(screen.getByText('Loading the contact messages')).toBeDefined();
    const first = await rowOf('The game does not start');
    expect(textOf(first)).toContain('Mia Visitor');
    expect(textOf(first)).toContain('mia@example.test');
    expect(textOf(first)).toContain('A problem with a game');
    expect(textOf(first)).toContain('New');
    expect(textOf(first)).toContain('Normal');
    const second = await rowOf('Advertise with you');
    expect(textOf(second)).toContain('In progress');
    expect(textOf(second)).toContain('High');
    expect(screen.queryByRole('button', { name: 'Thanks!' })).toBeNull();
    expect(api.listContactSubmissions).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, status: 'OPEN', sort: '-createdAt' },
      expect.anything(),
    );
  });

  it('shows every status once All statuses is chosen, and no status filter is sent', async () => {
    const user = renderScreen();
    await rowOf('The game does not start');
    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(textOf(status.querySelector('option'))).toBe('Status: open');
    await user.selectOptions(status, 'ALL');
    await rowOf('Thanks!');
    expect(memoryRouter.current()).toBe('/inbox/contact?status=ALL');
    expect(api.listContactSubmissions).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, sort: '-createdAt' },
      expect.anything(),
    );
  });

  it('shows the error state with the request id', async () => {
    api.listContactSubmissions.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-7' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the contact messages')).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
  });

  it('shows the empty state when nothing is open', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No open messages')).toBeDefined();
  });
});

describe('a message’s drawer', () => {
  it('opens from the URL and shows the message as plain text with Reply by email', async () => {
    stored[0] = sampleContactMessage({ message: '<img src=x onerror=alert(1)> hello' });
    memoryRouter.reset('/inbox/contact?open=message-1');
    renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'The game does not start' });
    await within(drawer).findByText('<img src=x onerror=alert(1)> hello');
    expect(drawer.querySelector('img')).toBeNull();
    const reply = within(drawer).getByRole('link', { name: 'Reply by email' });
    expect(attributeOf(reply, 'href')).toBe(
      'mailto:mia@example.test?subject=Re%3A%20The%20game%20does%20not%20start',
    );
  });

  it('opens from a row and closes back to the list, keeping the filters', async () => {
    memoryRouter.reset('/inbox/contact?priority=HIGH');
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Advertise with you' }));
    expect(memoryRouter.current()).toBe('/inbox/contact?priority=HIGH&open=message-2');
    const drawer = await screen.findByRole('dialog', { name: 'Advertise with you' });
    await user.click(within(drawer).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(memoryRouter.current()).toBe('/inbox/contact?priority=HIGH');
  });

  it('saves a status change with its reason, and the priority, in one PATCH', async () => {
    api.updateContactSubmission.mockImplementation((id, body) =>
      Promise.resolve(
        sampleContactMessage({
          id,
          status: body.status ?? 'NEW',
          priority: body.priority ?? 'NORMAL',
          updatedAt: '2026-12-15T11:00:00.000Z',
          events: [
            sampleInboxEvent({
              id: 'e1',
              kind: 'STATUS',
              fromValue: 'NEW',
              toValue: 'RESOLVED',
              message: body.note ?? '',
            }),
            sampleInboxEvent({
              id: 'e2',
              kind: 'PRIORITY',
              fromValue: 'NORMAL',
              toValue: 'LOW',
              message: '',
            }),
          ],
        }),
      ),
    );
    memoryRouter.reset('/inbox/contact?open=message-1');
    const user = renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'The game does not start' });
    const form = await within(drawer).findByRole('form', {
      name: 'Status and priority of the message',
    });
    expect(
      within(form).queryByRole('textbox', { name: 'Reason for the status change' }),
    ).toBeNull();
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Status' }), 'RESOLVED');
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Priority' }), 'LOW');
    await user.type(
      within(form).getByRole('textbox', { name: 'Reason for the status change' }),
      'Answered by email',
    );
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateContactSubmission).toHaveBeenCalledWith('message-1', {
        status: 'RESOLVED',
        priority: 'LOW',
        note: 'Answered by email',
        updatedAt: '2026-12-15T09:00:00.000Z',
      });
    });
    const history = await within(drawer).findByRole('list', { name: 'History' });
    expect(textOf(history)).toContain('Answered by email');
    expect(textOf(history)).toContain('Resolved');
    expect(textOf(history)).toContain('Low');
  });

  it('adds a note through the same PATCH, shown in the thread as text', async () => {
    api.updateContactSubmission.mockImplementation((id, body) =>
      Promise.resolve(
        sampleContactMessage({
          id,
          updatedAt: '2026-12-15T11:00:00.000Z',
          events: [sampleInboxEvent({ message: body.note ?? '' })],
        }),
      ),
    );
    memoryRouter.reset('/inbox/contact?open=message-1');
    const user = renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'The game does not start' });
    await user.type(
      await within(drawer).findByRole('textbox', { name: 'Add a note' }),
      'Asked <b>QA</b>',
    );
    await user.click(within(drawer).getByRole('button', { name: 'Add note' }));
    const notes = await within(drawer).findByRole('list', { name: 'Internal notes' });
    await within(notes).findByText('Asked <b>QA</b>');
    expect(api.updateContactSubmission).toHaveBeenCalledWith('message-1', {
      note: 'Asked <b>QA</b>',
      updatedAt: '2026-12-15T09:00:00.000Z',
    });
  });

  it('opens the stale-update dialog when someone else changed the message', async () => {
    api.updateContactSubmission.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else changed it.',
        requestId: 'req-1',
      }),
    );
    memoryRouter.reset('/inbox/contact?open=message-1');
    const user = renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'The game does not start' });
    const form = await within(drawer).findByRole('form', {
      name: 'Status and priority of the message',
    });
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Priority' }), 'HIGH');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByRole('alertdialog', {
        name: 'Someone else saved this while you were editing',
      }),
    ).toBeDefined();
  });
});
