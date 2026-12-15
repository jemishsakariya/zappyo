import { routes } from '@/lib/routes';

import type { SiteNavigation } from './navigation';

/**
 * The menus until admins can edit them (backend Phase 4; P1-FE-06 plan note). They follow the prototype,
 * except that "Collections" (no list page is planned) and "Cookie settings" (a button of the consent tool,
 * Phase 5) wait for their features.
 */
export const DEFAULT_NAVIGATION: SiteNavigation = {
  categories: [],
  main: [
    { label: 'Home', href: routes.home(), icon: 'home' },
    { label: 'Recently played', href: routes.recentlyPlayed(), icon: 'recently-played' },
    { label: 'New games', href: routes.newGames(), icon: 'new-games' },
    { label: 'Popular', href: routes.popularGames(), icon: 'popular' },
    { label: 'Favorites', href: routes.favorites(), icon: 'favorites' },
  ],
  footer: [
    {
      title: 'Games',
      links: [
        { label: 'New games', href: routes.newGames() },
        { label: 'Popular games', href: routes.popularGames() },
        { label: 'All games', href: routes.games() },
      ],
    },
    {
      title: 'Company',
      links: [
        { label: 'About us', href: routes.cmsPage('about-us') },
        { label: 'Blog', href: routes.blog() },
        { label: 'Contact us', href: routes.contactUs() },
        { label: 'Submit a game', href: routes.submitGame() },
      ],
    },
    {
      title: 'Legal',
      links: [
        { label: 'Privacy policy', href: routes.cmsPage('privacy-policy') },
        { label: 'Terms', href: routes.cmsPage('terms-and-conditions') },
        { label: 'Copyright & takedown', href: routes.cmsPage('copyright-and-takedown') },
      ],
    },
  ],
};
