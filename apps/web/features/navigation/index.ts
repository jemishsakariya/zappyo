/** Navigation: the site shell (header, sidebar, footer, skip link) and the menus it draws. */
export { SidebarScript } from './components/sidebar-script';
export { MAIN_CONTENT_ID, SiteShell } from './components/site-shell';
export { SearchBox } from './components/search-box';
export { loadBrand, type SiteBrand } from './lib/load-brand';
export {
  isActiveLink,
  type NavigationLink,
  type SidebarCategory,
  type SiteNavigation,
} from './lib/navigation';
export { loadSiteNavigation } from './lib/load-navigation';
