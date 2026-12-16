import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminNavigationMenu,
  NavigationItemInput,
  NavigationLinkTargets,
  ReplaceNavigationItemsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import {
  ACTION_ID,
  FOOTER_MENU_ID,
  HEADER_MENU_ID,
  MENU_UPDATED_AT,
  SECRET_ID,
  SUMMER_ID,
  sampleLinkTargets,
  sampleMenus,
} from '@/test/navigation-samples';

import type { NewNavigationMenuBody } from '../api/navigation.api';

import { NavigationScreen } from './navigation-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listMenus: vi.fn<() => Promise<AdminNavigationMenu[]>>(),
  listLinkTargets: vi.fn<() => Promise<NavigationLinkTargets>>(),
  createMenu: vi.fn<(body: NewNavigationMenuBody) => Promise<AdminNavigationMenu>>(),
  updateMenu: vi.fn(),
  deleteMenu: vi.fn<(menuId: string) => Promise<void>>(),
  replaceItems:
    vi.fn<(menuId: string, body: ReplaceNavigationItemsBody) => Promise<AdminNavigationMenu>>(),
}));
vi.mock('../api/navigation.api', () => api);

const SAVED_AT = '2026-12-05T10:00:00.000Z';

/** The menus the mocked API holds; changes write to it. */
let stored: AdminNavigationMenu[] = [];

/** The header's items as the API takes them back. */
const HEADER_INPUTS: NavigationItemInput[] = [
  {
    label: 'Games',
    linkType: 'INTERNAL_PATH',
    target: '/games',
    icon: null,
    opensNewTab: false,
    isVisible: true,
  },
  {
    label: 'Summer picks',
    linkType: 'COLLECTION',
    target: SUMMER_ID,
    icon: null,
    opensNewTab: false,
    isVisible: true,
  },
  {
    label: 'Studio',
    linkType: 'EXTERNAL',
    target: 'https://studio.example.com',
    icon: null,
    opensNewTab: true,
    isVisible: false,
  },
];

function renderScreen(path = '/navigation'): ReturnType<typeof renderInPanel> {
  memoryRouter.reset(path);
  return renderInPanel(<NavigationScreen />, { permissions: ['navigation.manage'] });
}

function toasts(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

function itemsOf(title: string): string[] {
  const list = screen.getByRole('list', { name: `Items of ${title}` });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getAllByRole('button')[1]?.textContent ?? '');
}

function itemRow(label: string): HTMLElement {
  const row = screen.getByRole('button', { name: label }).closest('li');
  if (row === null) {
    throw new Error(`no row for ${label}`);
  }
  return row;
}

async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  rowLabel: string,
  action: string,
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${rowLabel}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
}

async function openNewItem(user: ReturnType<typeof renderInPanel>): Promise<HTMLElement> {
  const card = await screen.findByRole('region', { name: 'Main links' });
  await user.click(within(card).getByRole('button', { name: 'Add an item' }));
  return screen.findByRole('dialog', { name: 'New item' });
}

beforeEach(() => {
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  stored = sampleMenus();
  api.listMenus.mockImplementation(() => Promise.resolve(stored));
  api.listLinkTargets.mockResolvedValue(sampleLinkTargets());
  api.replaceItems.mockImplementation((menuId, body) => {
    const menu = stored.find((item) => item.id === menuId);
    if (menu === undefined) {
      return Promise.reject(new Error('gone'));
    }
    const items = body.items.map((input, index) => ({
      ...input,
      id: `01900000-0000-7000-8000-${String(900 + index).padStart(12, '0')}`,
      sortOrder: index,
      href: input.linkType === 'COLLECTION' || input.target === SECRET_ID ? null : input.target,
      targetName: null,
    }));
    const saved = { ...menu, items, updatedAt: SAVED_AT };
    stored = stored.map((item) => (item.id === menuId ? saved : item));
    return Promise.resolve(saved);
  });
});

describe('the navigation screen', () => {
  it('shows the header items in order with where they lead, the hidden mark and the not-public warning', async () => {
    renderScreen();
    expect(screen.getByText('Loading the menus')).toBeDefined();
    await screen.findByRole('region', { name: 'Main links' });
    expect(itemsOf('Main links')).toEqual(['Games', 'Summer picks', 'Studio']);
    expect(within(itemRow('Games')).getByText('/games')).toBeDefined();
    expect(within(itemRow('Summer picks')).getByText('Collection · Summer picks')).toBeDefined();
    expect(within(itemRow('Summer picks')).getByText(/Not public/)).toBeDefined();
    expect(within(itemRow('Games')).queryByText(/Not public/)).toBeNull();
    expect(within(itemRow('Studio')).getByText('Hidden')).toBeDefined();
    expect(
      screen
        .getByRole('switch', { name: 'Show Studio on the website' })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(screen.queryByRole('region', { name: 'Company' })).toBeNull();
  });

  it('keeps the place in the URL and shows the footer sections', async () => {
    const user = renderScreen();
    await screen.findByRole('region', { name: 'Main links' });
    await user.click(screen.getByRole('button', { name: 'Footer' }));
    expect(memoryRouter.replace).toHaveBeenLastCalledWith('/navigation?location=FOOTER', {
      scroll: false,
    });
    expect(await screen.findByRole('region', { name: 'Company' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Footer' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('button', { name: 'New section' })).toBeDefined();
  });

  it('saves a new order with every item and the menu’s updatedAt', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Games', 'Move down');
    await waitFor(() => {
      expect(api.replaceItems).toHaveBeenCalledWith(HEADER_MENU_ID, {
        items: [HEADER_INPUTS[1], HEADER_INPUTS[0], HEADER_INPUTS[2]],
        updatedAt: MENU_UPDATED_AT,
      });
    });
    await waitFor(() => {
      expect(itemsOf('Main links')).toEqual(['Summer picks', 'Games', 'Studio']);
    });
  });

  it('refuses an outside link that is not https, then adds it', async () => {
    const user = renderScreen();
    const dialog = await openNewItem(user);
    await user.type(within(dialog).getByLabelText('Label (required)'), 'Our studio');
    await user.click(within(dialog).getByRole('radio', { name: 'An outside address' }));
    await user.type(
      within(dialog).getByLabelText('Address (required)'),
      'http://studio.example.com',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(
      await within(dialog).findByText('Enter a full address that starts with https://.'),
    ).toBeDefined();
    expect(api.replaceItems).not.toHaveBeenCalled();

    const address = within(dialog).getByLabelText('Address (required)');
    await user.clear(address);
    await user.type(address, 'https://studio.example.com/about');
    await user.click(within(dialog).getByLabelText('Opens in a new tab'));
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    await waitFor(() => {
      expect(api.replaceItems).toHaveBeenCalledWith(HEADER_MENU_ID, {
        items: [
          ...HEADER_INPUTS,
          {
            label: 'Our studio',
            linkType: 'EXTERNAL',
            target: 'https://studio.example.com/about',
            icon: null,
            opensNewTab: true,
            isVisible: true,
          },
        ],
        updatedAt: MENU_UPDATED_AT,
      });
    });
  });

  it('warns when the chosen category is not public, and links a category by its id', async () => {
    const user = renderScreen();
    const dialog = await openNewItem(user);
    await user.type(within(dialog).getByLabelText('Label (required)'), 'Secrets');
    await user.click(within(dialog).getByRole('radio', { name: 'A category' }));
    const category = within(dialog).getByLabelText('Category (required)');
    await waitFor(() => {
      expect(
        within(category).getByRole('option', { name: 'Secret levels (not public)' }),
      ).toBeDefined();
    });
    await user.selectOptions(category, ACTION_ID);
    expect(within(dialog).queryByText(/is not public/)).toBeNull();
    await user.selectOptions(category, SECRET_ID);
    expect(
      within(dialog).getByText(
        'This category is not public: the website leaves the item out until it is.',
      ),
    ).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    await waitFor(() => {
      expect(api.replaceItems.mock.lastCall?.[1].items.at(-1)).toEqual({
        label: 'Secrets',
        linkType: 'CATEGORY',
        target: SECRET_ID,
        icon: null,
        opensNewTab: false,
        isVisible: true,
      });
    });
  });

  it('shows a hidden item with its switch', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('switch', { name: 'Show Studio on the website' }));
    await waitFor(() => {
      expect(api.replaceItems).toHaveBeenCalledWith(HEADER_MENU_ID, {
        items: [HEADER_INPUTS[0], HEADER_INPUTS[1], { ...HEADER_INPUTS[2], isVisible: true }],
        updatedAt: MENU_UPDATED_AT,
      });
    });
    expect(toasts('success')).toContain(
      'Studio is shown on the website. The website updates within a few seconds.',
    );
  });

  it('deletes an item after asking', async () => {
    const user = renderScreen();
    await pickFromMenu(user, 'Summer picks', 'Delete…');
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete "Summer picks"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete item' }));
    await waitFor(() => {
      expect(api.replaceItems).toHaveBeenCalledWith(HEADER_MENU_ID, {
        items: [HEADER_INPUTS[0], HEADER_INPUTS[2]],
        updatedAt: MENU_UPDATED_AT,
      });
    });
  });

  it('adds a footer section with a key made from its title', async () => {
    api.createMenu.mockImplementation((body) => {
      const footer = sampleMenus().find((menu) => menu.id === FOOTER_MENU_ID);
      return footer === undefined
        ? Promise.reject(new Error('no footer'))
        : Promise.resolve({ ...footer, title: body.title });
    });
    const user = renderScreen('/navigation?location=FOOTER');
    await screen.findByRole('region', { name: 'Company' });
    await user.click(screen.getByRole('button', { name: 'New section' }));
    const dialog = await screen.findByRole('dialog', { name: 'New section' });
    await user.type(within(dialog).getByLabelText('Title (required)'), 'Help and support');
    await user.click(within(dialog).getByRole('button', { name: 'Add section' }));
    await waitFor(() => {
      expect(api.createMenu).toHaveBeenCalledWith({
        key: 'footer-help-and-support',
        location: 'FOOTER',
        title: 'Help and support',
        isVisible: true,
      });
    });
  });

  it('puts a title in use on the title field', async () => {
    api.createMenu.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'ALREADY_EXISTS',
        message: 'Another menu already has this key.',
        requestId: 'r-3',
      }),
    );
    const user = renderScreen('/navigation?location=FOOTER');
    await screen.findByRole('region', { name: 'Company' });
    await user.click(screen.getByRole('button', { name: 'New section' }));
    const dialog = await screen.findByRole('dialog', { name: 'New section' });
    await user.type(within(dialog).getByLabelText('Title (required)'), 'Company');
    await user.click(within(dialog).getByRole('button', { name: 'Add section' }));
    expect(
      await within(dialog).findByText(
        'Another section here already has this title. Choose another title.',
      ),
    ).toBeDefined();
  });

  it('says when a place has no menu, and shows the error with Try again', async () => {
    api.listMenus.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'r-1' }),
    );
    const user = renderScreen('/navigation?location=SOCIAL');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No menu here yet')).toBeDefined();
  });
});
