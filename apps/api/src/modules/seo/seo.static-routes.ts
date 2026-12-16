/**
 * The fixed pages with SEO fields of their own (`STATIC_SEO_ROUTE_KEYS`): their paths and their default title
 * and description, the same words the website shows on them (kyp/frontend/seo.md section 2). An admin may
 * override them per route; they are always indexable.
 */
import { publicPaths, type SeoTitleTemplateKey, type StaticSeoRouteKey } from '@zappyo/validation';

export interface StaticSeoRoute {
  path: string;
  template: SeoTitleTemplateKey;
  /** For `{title}`. */
  title: string;
  /** Empty: the site's default description. */
  description: string;
}

export const STATIC_SEO_ROUTES: Readonly<Record<StaticSeoRouteKey, StaticSeoRoute>> = {
  home: { path: publicPaths.home(), template: 'home', title: 'Home', description: '' },
  games: {
    path: publicPaths.games(),
    template: 'list',
    title: 'All Games',
    description: 'Every game on the site, ready to play in your browser.',
  },
  'new-games': {
    path: publicPaths.newGames(),
    template: 'list',
    title: 'New Games',
    description: 'The latest games added to the site, newest first.',
  },
  'popular-games': {
    path: publicPaths.popularGames(),
    template: 'list',
    title: 'Popular Games',
    description: 'The games people are playing most right now.',
  },
  'trending-games': {
    path: publicPaths.trendingGames(),
    template: 'list',
    title: 'Trending Games',
    description: 'The games rising fastest this week.',
  },
  faq: {
    path: publicPaths.faq(),
    template: 'list',
    title: 'FAQ',
    description: 'Answers to common questions about the site and its games.',
  },
  blog: {
    path: publicPaths.blog(),
    template: 'list',
    title: 'Blog',
    description: 'News, guides and tips about the games on the site.',
  },
  'contact-us': {
    path: publicPaths.contactUs(),
    template: 'list',
    title: 'Contact us',
    description: 'Send the team a question, an idea or a request.',
  },
  'submit-game': {
    path: publicPaths.submitGame(),
    template: 'list',
    title: 'Submit your game',
    description: 'Publish your HTML5 or WebGL game on the site: what we accept and how to send it.',
  },
};
