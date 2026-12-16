import type {
  AdminNavigationItem,
  AdminNavigationMenu,
  NavigationLinkTargets,
} from '@zappyo/validation';

/** Sample menus for the navigation tests (P4-AD-16). Ids are UUID v7, as `IdSchema` asks. */

export const HEADER_MENU_ID = '01900000-0000-7000-8000-000000000501';
export const FOOTER_MENU_ID = '01900000-0000-7000-8000-000000000502';
export const ITEM_IDS = [
  '01900000-0000-7000-8000-000000000511',
  '01900000-0000-7000-8000-000000000512',
  '01900000-0000-7000-8000-000000000513',
  '01900000-0000-7000-8000-000000000514',
] as const;
export const SUMMER_ID = '01900000-0000-7000-8000-000000000521';
export const ACTION_ID = '01900000-0000-7000-8000-000000000522';
export const SECRET_ID = '01900000-0000-7000-8000-000000000523';
export const ABOUT_ID = '01900000-0000-7000-8000-000000000524';
export const MENU_UPDATED_AT = '2026-12-02T10:00:00.000Z';

export function sampleItem(overrides: Partial<AdminNavigationItem> = {}): AdminNavigationItem {
  return {
    id: ITEM_IDS[0],
    label: 'Games',
    linkType: 'INTERNAL_PATH',
    target: '/games',
    icon: null,
    opensNewTab: false,
    isVisible: true,
    sortOrder: 0,
    href: '/games',
    targetName: null,
    ...overrides,
  };
}

/** The header (all games, a draft collection, a hidden outside link) and one footer section. */
export function sampleMenus(): AdminNavigationMenu[] {
  return [
    {
      id: HEADER_MENU_ID,
      key: 'header-main',
      location: 'HEADER',
      title: 'Main links',
      isVisible: true,
      sortOrder: 0,
      items: [
        sampleItem(),
        sampleItem({
          id: ITEM_IDS[1],
          label: 'Summer picks',
          linkType: 'COLLECTION',
          target: SUMMER_ID,
          sortOrder: 1,
          href: null,
          targetName: 'Summer picks',
        }),
        sampleItem({
          id: ITEM_IDS[2],
          label: 'Studio',
          linkType: 'EXTERNAL',
          target: 'https://studio.example.com',
          opensNewTab: true,
          isVisible: false,
          sortOrder: 2,
          href: 'https://studio.example.com',
        }),
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: MENU_UPDATED_AT,
    },
    {
      id: FOOTER_MENU_ID,
      key: 'footer-company',
      location: 'FOOTER',
      title: 'Company',
      isVisible: true,
      sortOrder: 0,
      items: [
        sampleItem({
          id: ITEM_IDS[3],
          label: 'About us',
          linkType: 'PAGE',
          target: ABOUT_ID,
          href: '/about-us',
          targetName: 'About us',
        }),
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: MENU_UPDATED_AT,
    },
  ];
}

export function sampleLinkTargets(): NavigationLinkTargets {
  return {
    categories: [
      { id: ACTION_ID, name: 'Action', href: '/category/action' },
      { id: SECRET_ID, name: 'Secret levels', href: null },
    ],
    pages: [{ id: ABOUT_ID, name: 'About us', href: '/about-us' }],
    collections: [{ id: SUMMER_ID, name: 'Summer picks', href: null }],
  };
}
