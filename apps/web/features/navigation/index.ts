/** Navigation: the site shell (header, sidebar, footer, skip link) and the menus it draws. */
export { SidebarScript } from './components/sidebar-script';
export { MAIN_CONTENT_ID, SiteShell } from './components/site-shell';
export { SearchBox } from './components/search-box';
export { DEFAULT_NAVIGATION } from './lib/default-navigation';
export { loadBrand, type SiteBrand } from './lib/load-brand';
export {
  isActiveLink,
  type NavigationLink,
  type SidebarCategory,
  type SiteNavigation,
} from './lib/navigation';
export { loadSidebarCategories, sidebarCategoriesFrom } from './lib/sidebar-categories';
