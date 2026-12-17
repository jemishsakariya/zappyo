/**
 * The demo catalogue for `pnpm db:seed:demo` (kyp/backend/database-design.md section 15, development
 * only): made-up categories and games so the website is not empty locally and the Lighthouse run measures
 * pages that look like the real site (P3-PL-03). Every name here is invented for Zappyo. Pure data, so it
 * is tested without services.
 */
import { createSlug } from '@zappyo/utilities';

export interface DemoCategory {
  slug: string;
  name: string;
  /** The colour of its chip and art, 0 to 359. */
  hue: number;
  description: string;
}

export interface DemoGame {
  /** Fixed, so running the seed again finds it. */
  slug: string;
  /** `demo` and its position: the game host's name for it (4 to 32 lowercase letters and digits). */
  gameKey: string;
  title: string;
  shortDescription: string;
  /** Slugs of its categories; the first is the primary one. */
  categorySlugs: readonly string[];
  /** Days before the seed ran that it was published, so "New this week" holds a few. */
  publishedDaysAgo: number;
  /** Plays, likes and dislikes, so the "most played" and rating parts of the pages have numbers. */
  plays: number;
  likes: number;
  dislikes: number;
}

export const DEMO_CATEGORIES: readonly DemoCategory[] = [
  { slug: 'action', name: 'Action', hue: 350, description: 'Fast games that keep you moving.' },
  { slug: 'puzzle', name: 'Puzzle', hue: 210, description: 'Think, plan and solve.' },
  { slug: 'racing', name: 'Racing', hue: 25, description: 'Cars, boats and anything with speed.' },
  { slug: 'arcade', name: 'Arcade', hue: 280, description: 'Short rounds and high scores.' },
  { slug: 'sports', name: 'Sports', hue: 140, description: 'Ball games and matches.' },
  { slug: 'strategy', name: 'Strategy', hue: 45, description: 'Build, defend and outsmart.' },
  { slug: 'casual', name: 'Casual', hue: 180, description: 'Easy to pick up, hard to put down.' },
  { slug: 'adventure', name: 'Adventure', hue: 100, description: 'Explore new places.' },
];

/** Invented titles, each with its categories (indexes into `DEMO_CATEGORIES`). */
const GAME_LINES: readonly (readonly [string, string, readonly number[]])[] = [
  ['Falling Stars', 'Catch the falling stars before they reach the ground.', [3, 6]],
  ['Block Drift', 'Slide the blocks into lines and clear the board.', [1, 6]],
  ['Neon Runner', 'Run, jump and dodge through a glowing city.', [0, 3]],
  ['Harbour Dash', 'Steer a little boat through a busy harbour.', [2]],
  ['Tile Garden', 'Match tiles to grow a garden of flowers.', [1, 6]],
  ['Sky Lanes', 'Fly between the clouds and collect the rings.', [0, 7]],
  ['Pocket Goal', 'Score as many goals as you can in one minute.', [4, 3]],
  ['Castle Keep', 'Build walls and keep the castle safe until dawn.', [5]],
  ['Bubble Pop Party', 'Pop the bubbles of the same colour.', [6, 3]],
  ['Desert Rally', 'Race across the dunes against the clock.', [2, 0]],
  ['Maze Lantern', 'Find the way out with only a small light.', [1, 7]],
  ['Rocket Hop', 'Hop from planet to planet without falling.', [3, 0]],
  ['Court Kings', 'A quick game of street basketball.', [4]],
  ['Island Builder', 'Grow a small island into a busy town.', [5, 6]],
  ['Shape Shift', 'Turn the shapes until they fit the holes.', [1]],
  ['Turbo Kart', 'Drift around tight corners and take the lead.', [2, 3]],
  ['Forest Trail', 'Follow the trail and find what is hidden.', [7]],
  ['Snake Garden', 'Grow the longest snake in the garden.', [3, 6]],
  ['Number Stack', 'Add up the numbers to clear the stack.', [1]],
  ['Penalty Hero', 'Take the penalties, then save them.', [4, 0]],
  ['Tower Line', 'Place towers along the path and stop every wave.', [5, 0]],
  ['Paper Planes', 'Fold a plane and see how far it flies.', [6, 7]],
  ['Color Flow', 'Join the dots of each colour without crossing.', [1, 6]],
  ['Space Miner', 'Dig for crystals on a quiet moon.', [7, 5]],
  ['Brick Breaker Pro', 'Bounce the ball and break every brick.', [3]],
  ['Ski Slope', 'Race down the mountain past the flags.', [4, 2]],
  ['Farm Friends', 'Look after the animals on a small farm.', [6]],
  ['Knight Path', 'Move the knight to every square once.', [1, 5]],
  ['Cave Explorer', 'Explore the caves and find the way back.', [7, 0]],
  ['Mini Golf World', 'Eighteen holes of tricky mini golf.', [4, 6]],
  ['Gem Swap', 'Swap the gems to make rows of three.', [6, 1]],
  ['Drift King', 'Keep the car sideways for as long as you can.', [2]],
  ['Pixel Defender', 'Protect your base from waves of invaders.', [0, 3]],
  ['Word Wheel', 'Spin the letters and find every word.', [1]],
  ['Battle Fleet', 'Place your ships and find the other fleet.', [5]],
  ['Jungle Jump', 'Swing from vine to vine through the jungle.', [7, 0]],
  ['Tennis Rally', 'Keep the rally going as long as you can.', [4]],
  ['Cookie Factory', 'Bake, pack and sell the cookies.', [6, 5]],
  ['Ghost Hunt', 'Light up the old house and find the ghosts.', [7, 3]],
  ['Speed Boat', 'Race the boat along the river.', [2, 4]],
];

/** A small number generator with a fixed start, so the demo numbers are the same every run. */
export function numbersFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function slugOfCategory(index: number): string {
  const category = DEMO_CATEGORIES[index];
  if (category === undefined) {
    throw new Error(`No demo category at ${String(index)}.`);
  }
  return category.slug;
}

export const DEMO_GAMES: readonly DemoGame[] = GAME_LINES.map(
  ([title, shortDescription, categories], index) => {
    const next = numbersFrom(index + 1);
    const plays = Math.round(500 + next() * 90_000);
    const likes = Math.round(20 + next() * 900);
    return {
      slug: createSlug(title),
      gameKey: `demo${String(index + 1).padStart(2, '0')}`,
      title,
      shortDescription,
      categorySlugs: categories.map(slugOfCategory),
      // Two a day for the first week, then further apart.
      publishedDaysAgo: index < 14 ? Math.floor(index / 2) : 7 + (index - 14) * 2,
      plays,
      likes,
      dislikes: Math.round(likes * (0.05 + next() * 0.2)),
    };
  },
);

export interface DemoBlogPost {
  /** Fixed, so running the seed again finds it; the Lighthouse run measures `/blog/{slug}`. */
  slug: string;
  title: string;
  excerpt: string;
  /** Plain paragraphs; the seed writes them as the post's (already safe) HTML. */
  paragraphs: readonly string[];
}

/**
 * One published blog post, so the Lighthouse run and the JavaScript budget measure a blog post page like
 * the real site's (P8-FE-01, P8-PL-11). Invented text, no picture.
 */
export const DEMO_BLOG_POST: DemoBlogPost = {
  slug: 'five-games-for-a-coffee-break',
  title: 'Five games for a coffee break',
  excerpt: 'Short rounds you can finish before your coffee gets cold.',
  paragraphs: [
    'Some days you have five minutes and nothing else. These games start at once, need no account and end before the kettle has cooled down.',
    'Falling Stars is the gentlest of the five: catch what drops, miss a few, and try again. Block Drift asks a little more thinking, one line at a time.',
    'Neon Runner is for the days you want speed. The city glows, the jumps get longer, and a single round rarely lasts more than a minute.',
    'Pocket Goal gives you one minute and a ball. Score as many goals as you can, then see whether you can beat it on the next try.',
    'Bubble Pop Party closes the list: pop the bubbles of the same colour and watch the board empty. Every game here plays in the browser, on a phone or a computer.',
  ],
};
