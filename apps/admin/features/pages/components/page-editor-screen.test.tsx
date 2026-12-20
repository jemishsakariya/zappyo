import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminPage,
  AdminSeoMetadata,
  ContentPreviewToken,
  PageActionBody,
  PermissionKey,
  UpdatePageBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { PendingTab } from '@/lib/open-tab';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { samplePage } from '@/test/page-samples';
import { sampleSeoMetadata } from '@/test/seo-samples';

import type { NewPageBody, PublishPageRequest, SchedulePageRequest } from '../api/pages.api';
import { EditPageScreen, NewPageScreen } from './page-editor-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  pagePath: (id: string) => `/pages/${id}`,
  listPages: vi.fn(),
  getPage: vi.fn<(id: string) => Promise<AdminPage>>(),
  createPage: vi.fn<(body: NewPageBody) => Promise<AdminPage>>(),
  updatePage: vi.fn<(id: string, body: UpdatePageBody) => Promise<AdminPage>>(),
  publishPage: vi.fn<(id: string, body: PublishPageRequest) => Promise<AdminPage>>(),
  schedulePage: vi.fn<(id: string, body: SchedulePageRequest) => Promise<AdminPage>>(),
  unpublishPage: vi.fn<(id: string, body: PageActionBody) => Promise<AdminPage>>(),
  createPagePreviewToken: vi.fn<(id: string) => Promise<ContentPreviewToken>>(),
  deletePage: vi.fn<(id: string) => Promise<void>>(),
  restorePage: vi.fn<(id: string) => Promise<AdminPage>>(),
}));
vi.mock('../api/pages.api', () => api);

const seoApi = vi.hoisted(() => ({
  getSeoMetadata: vi.fn<(target: string, id: string) => Promise<AdminSeoMetadata>>(),
  saveSeoMetadata: vi.fn(),
}));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

const tabs = vi.hoisted(() => ({ openPendingTab: vi.fn<() => PendingTab | null>() }));
vi.mock('@/lib/open-tab', () => tabs);

// The real editor is tested on its own; here a plain stand-in holds the value.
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

const UPDATED_AT = '2026-12-02T10:00:00.000Z';
const SAVED_AT = '2026-12-03T10:00:00.000Z';

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-5' });
}

function renderEdit(
  permissions: PermissionKey[] = ['pages.manage'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<EditPageScreen pageId="about" />, { permissions });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

/** The names of the buttons in the Publishing card. */
function actionNames(): string[] {
  return within(screen.getByRole('group', { name: 'Status actions' }))
    .getAllByRole('button')
    .map((button) => button.textContent);
}

beforeEach(() => {
  memoryRouter.reset('/pages/about');
  toast.clear();
  for (const mock of Object.values(api)) {
    if (typeof mock !== 'function' || !('mockReset' in mock)) {
      continue;
    }
    mock.mockReset();
  }
  api.getPage.mockResolvedValue(samplePage({ status: 'DRAFT', publishedAt: null }));
  seoApi.getSeoMetadata
    .mockReset()
    .mockResolvedValue(
      sampleSeoMetadata({ entityType: 'page', entityId: 'about', label: 'About us' }),
    );
});

describe('a new page', () => {
  it('is created as a draft with a slug from the title, and opens in the editor', async () => {
    api.createPage.mockResolvedValue(samplePage({ id: 'page-new', status: 'DRAFT' }));
    const user = renderInPanel(<NewPageScreen />, { permissions: ['pages.manage'] });
    await user.type(screen.getByLabelText('Title (required)'), 'About us');
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'about-us');
    await user.type(screen.getByLabelText('Content'), '<p>Hello.</p>');
    await user.click(screen.getByLabelText('May be listed in the footer menu'));
    await user.click(screen.getByRole('button', { name: 'Create page' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/pages/page-new');
    });
    expect(api.createPage).toHaveBeenCalledWith({
      title: 'About us',
      slug: 'about-us',
      contentHtml: '<p>Hello.</p>',
      showInHeader: false,
      showInFooter: true,
    });
  });

  it('refuses a slug the website uses itself, and shows a slug another page uses on the field', async () => {
    const user = renderInPanel(<NewPageScreen />, { permissions: ['pages.manage'] });
    await user.type(screen.getByLabelText('Title (required)'), 'Games');
    await user.click(screen.getByRole('button', { name: 'Create page' }));
    expect(
      await screen.findByText('The website uses this address itself. Choose another slug.'),
    ).toBeDefined();
    expect(api.createPage).not.toHaveBeenCalled();

    api.createPage.mockRejectedValue(apiError(409, 'SLUG_TAKEN', 'Another page uses this slug.'));
    const slug = screen.getByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'our-games');
    await user.click(screen.getByRole('button', { name: 'Create page' }));
    expect(await screen.findByText('Another page uses this slug.')).toBeDefined();
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });
});

describe('editing a page', () => {
  it('loads the page, saves a draft against the version shown, and keeps a revision', async () => {
    api.updatePage.mockResolvedValue(
      samplePage({ status: 'DRAFT', title: 'About Zappyo', updatedAt: SAVED_AT }),
    );
    const user = renderEdit();
    expect(screen.getByText('Loading the page')).toBeDefined();
    const title = await screen.findByLabelText('Title (required)');
    expect(screen.getByRole('heading', { level: 1, name: 'About us' })).toBeDefined();
    await user.clear(title);
    await user.type(title, 'About Zappyo');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(api.updatePage).toHaveBeenCalledWith('about', {
        title: 'About Zappyo',
        slug: 'about',
        contentHtml: '<p>We make games.</p>',
        showInHeader: false,
        showInFooter: true,
        updatedAt: UPDATED_AT,
      });
    });
    expect(successToasts()).toEqual(['Page saved']);
  });

  it('warns that the old address will redirect when a published page’s slug changes', async () => {
    api.getPage.mockResolvedValue(samplePage());
    const user = renderEdit();
    const slug = await screen.findByLabelText('Slug (required)');
    expect(screen.queryByText(/the old address redirects to it/)).toBeNull();
    await user.type(slug, '-zappyo');
    expect(screen.getByText(/the old address redirects to it/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined();
    const view = screen.getByRole('link', { name: 'View on site (opens in a new tab)' });
    expect(view.getAttribute('href')).toBe('https://site.example.test/about');
    expect(screen.getByRole('link', { name: 'Revisions' }).getAttribute('href')).toBe(
      '/pages/about/revisions',
    );
  });

  it('does not warn about a redirect for a draft', async () => {
    const user = renderEdit();
    const slug = await screen.findByLabelText('Slug (required)');
    await user.type(slug, '-zappyo');
    expect(screen.queryByText(/the old address redirects to it/)).toBeNull();
    expect(screen.queryByRole('link', { name: /View on site/ })).toBeNull();
  });

  it('opens read only for an SEO Manager, with only the SEO card to change', async () => {
    renderEdit(['seo.manage']);
    expect(
      await screen.findByText(/You can change only the SEO fields of this page/),
    ).toBeDefined();
    expect(screen.getByLabelText('Title (required)')).toHaveProperty('readOnly', true);
    expect(screen.queryByRole('group', { name: 'Status actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move to bin' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Revisions' })).toBeNull();
    expect(seoApi.getSeoMetadata).toHaveBeenCalledWith('page', 'about', expect.anything());
  });

  it('moves the page to the bin after asking, then opens the list with Undo in the toast', async () => {
    api.deletePage.mockResolvedValue(undefined);
    api.restorePage.mockResolvedValue(samplePage({ status: 'DRAFT' }));
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Move to bin' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: "Move 'About us' to the bin?",
    });
    expect(api.deletePage).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Move page to bin' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/pages');
    });
    expect(api.deletePage).toHaveBeenCalledWith('about');
    const moved = currentToasts().find((item) => item.kind === 'success');
    expect(moved?.message).toBe(
      "'About us' moved to the bin. The website updates within a few seconds.",
    );
    if (moved?.kind === 'success') {
      moved.action?.onAction();
    }
    await waitFor(() => {
      expect(successToasts()).toContain("'About us' restored as a draft");
    });
    expect(api.restorePage).toHaveBeenCalledWith('about');
  });

  it('says so when the page does not exist', async () => {
    api.getPage.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Page not found.'));
    renderEdit();
    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });
});

describe('the status actions', () => {
  it('are offered per status', async () => {
    renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    expect(actionNames()).toEqual(['Preview', 'Publish', 'Schedule…']);
    expect(screen.getByText('A draft: only admins see it.')).toBeDefined();
    cleanup();

    api.getPage.mockResolvedValue(
      samplePage({ status: 'SCHEDULED', scheduledPublishAt: '2030-01-02T10:30:00.000Z' }),
    );
    renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    expect(actionNames()).toEqual(['Preview', 'Publish now', 'Change time…', 'Unpublish']);
    expect(screen.getByText(/^Scheduled for 2 Jan 2030, \d\d:\d\d\./)).toBeDefined();
    cleanup();

    api.getPage.mockResolvedValue(samplePage());
    renderEdit();
    await screen.findByRole('group', { name: 'Status actions' });
    expect(actionNames()).toEqual(['Preview', 'Unpublish']);
    expect(screen.getByText('Live at /about.')).toBeDefined();
  });

  it('publishes after asking, and the page shows its new status', async () => {
    api.publishPage.mockResolvedValue(samplePage({ updatedAt: SAVED_AT }));
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Publish 'About us'?" });
    await user.click(within(dialog).getByRole('button', { name: 'Publish page' }));
    await waitFor(() => {
      expect(actionNames()).toEqual(['Preview', 'Unpublish']);
    });
    expect(api.publishPage).toHaveBeenCalledWith('about', {
      updatedAt: UPDATED_AT,
      confirmLegalReviewPending: false,
    });
    expect(successToasts()).toEqual(['Page published. The website updates within a few seconds.']);
  });

  it('warns before publishing a starter text awaiting legal review, and says the admin confirmed', async () => {
    api.getPage.mockResolvedValue(
      samplePage({ status: 'DRAFT', needsLegalReview: true, title: 'Privacy policy' }),
    );
    api.publishPage.mockResolvedValue(samplePage({ needsLegalReview: true }));
    const user = renderEdit();
    expect(
      await screen.findByText('Template — needs legal review before publishing'),
    ).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/still marked “Needs legal review”/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Publish page anyway' }));
    await waitFor(() => {
      expect(api.publishPage).toHaveBeenCalledWith('about', {
        updatedAt: UPDATED_AT,
        confirmLegalReviewPending: true,
      });
    });
  });

  it('clears the legal review mark when the admin says a lawyer checked the text', async () => {
    api.getPage.mockResolvedValue(samplePage({ status: 'DRAFT', needsLegalReview: true }));
    api.updatePage.mockResolvedValue(samplePage({ status: 'DRAFT', updatedAt: SAVED_AT }));
    const user = renderEdit();
    await user.click(await screen.findByLabelText('A lawyer has checked this text'));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(api.updatePage).toHaveBeenCalledWith(
        'about',
        expect.objectContaining({ needsLegalReview: false, updatedAt: UPDATED_AT }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByText('Template — needs legal review before publishing')).toBeNull();
    });
  });

  it('schedules only at a time in the future', async () => {
    const publishAt = new Date('2030-01-02T10:30').toISOString();
    api.schedulePage.mockResolvedValue(
      samplePage({ status: 'SCHEDULED', scheduledPublishAt: publishAt, updatedAt: SAVED_AT }),
    );
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Schedule…' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Schedule 'About us'?" });
    const confirm = within(dialog).getByRole('button', { name: 'Schedule publishing' });
    const field = within(dialog).getByLabelText('Publish on');
    fireEvent.change(field, { target: { value: '2020-01-02T10:30' } });
    expect(within(dialog).getByText('Choose a time in the future.')).toBeDefined();
    expect(confirm.hasAttribute('disabled')).toBe(true);
    fireEvent.change(field, { target: { value: '2030-01-02T10:30' } });
    await user.click(confirm);
    await waitFor(() => {
      expect(api.schedulePage).toHaveBeenCalledWith('about', {
        updatedAt: UPDATED_AT,
        publishAt,
        confirmLegalReviewPending: false,
      });
    });
    expect(successToasts()[0]).toMatch(/^Page scheduled for 2 Jan 2030, 10:30\.$/);
    expect(actionNames()).toEqual(['Preview', 'Publish now', 'Change time…', 'Unpublish']);
  });

  it('unpublishes after asking', async () => {
    api.getPage.mockResolvedValue(samplePage());
    api.unpublishPage.mockResolvedValue(samplePage({ status: 'UNPUBLISHED', updatedAt: SAVED_AT }));
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Unpublish' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Unpublish 'About us'?" });
    expect(within(dialog).getByText(/Visitors get “Page not found” at \/about/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Unpublish page' }));
    await waitFor(() => {
      expect(api.unpublishPage).toHaveBeenCalledWith('about', { updatedAt: UPDATED_AT });
    });
    expect(
      await screen.findByText('Taken off the website: visitors get “Page not found”.'),
    ).toBeDefined();
  });

  it('wait while the form has unsaved changes', async () => {
    const user = renderEdit();
    const title = await screen.findByLabelText('Title (required)');
    await user.type(title, '!');
    expect(screen.getByRole('button', { name: 'Publish' }).hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Preview (opens in a new tab)' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByText(/Save your changes first/)).toBeDefined();
  });

  it('loads the latest version when someone else saved meanwhile', async () => {
    api.publishPage.mockRejectedValue(apiError(409, 'STALE_UPDATE', 'Changed meanwhile.'));
    const user = renderEdit();
    await screen.findByRole('button', { name: 'Publish' });
    api.getPage.mockResolvedValue(
      samplePage({ status: 'DRAFT', title: 'About the team', updatedAt: SAVED_AT }),
    );
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish page' }));
    expect(
      await within(dialog).findByText(/Someone else changed this page meanwhile/),
    ).toBeDefined();
    expect(screen.getByLabelText('Title (required)')).toHaveProperty('value', 'About the team');
  });
});

describe('the preview', () => {
  function fakeTab(): PendingTab & {
    go: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  } {
    return { go: vi.fn<(url: string) => void>(), close: vi.fn<() => void>() };
  }

  it('opens the website’s preview of the page with a fresh token in a new tab', async () => {
    const tab = fakeTab();
    tabs.openPendingTab.mockReturnValue(tab);
    api.createPagePreviewToken.mockResolvedValue({
      token: 'tok.en',
      expiresAt: '2026-12-16T10:15:00.000Z',
    });
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Preview (opens in a new tab)' }));
    await waitFor(() => {
      expect(tab.go).toHaveBeenCalledWith(
        'https://site.example.test/preview/pages/about?token=tok.en',
      );
    });
    expect(api.createPagePreviewToken).toHaveBeenCalledWith('about');
  });

  it('closes the tab and says so when no token is given', async () => {
    const tab = fakeTab();
    tabs.openPendingTab.mockReturnValue(tab);
    api.createPagePreviewToken.mockRejectedValue(apiError(403, 'FORBIDDEN', 'Not allowed.'));
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Preview (opens in a new tab)' }));
    await waitFor(() => {
      expect(tab.close).toHaveBeenCalled();
    });
    expect(currentToasts().map((item) => item.message)).toEqual(['Not allowed.']);
  });

  it('asks to allow pop-ups when the browser blocks the tab', async () => {
    tabs.openPendingTab.mockReturnValue(null);
    api.createPagePreviewToken.mockResolvedValue({
      token: 'tok.en',
      expiresAt: '2026-12-16T10:15:00.000Z',
    });
    const user = renderEdit();
    await user.click(await screen.findByRole('button', { name: 'Preview (opens in a new tab)' }));
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toEqual([
        'The browser blocked the preview tab. Allow pop-ups for this panel.',
      ]);
    });
  });
});
