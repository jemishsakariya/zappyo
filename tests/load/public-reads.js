/**
 * The website server's reads (P8-BE-08, P8-PL-10): one iteration is one page render and sends the API
 * requests that page makes. Popular games are picked more often than the long tail, as visitors do.
 *
 *   k6 run -e API_URL=http://localhost:4610 -e WEBSITE_SECRET=… -e RATE=50 -e DURATION=1m public-reads.js
 *
 * Mix of pages: game page 45 % (the game, its related games, `/play`), homepage 15 %, category 15 %, a game
 * list 10 %, search 10 % (results and suggestions), tag 5 %. Results: kyp/backend/performance.md section 6.
 */
import { check } from 'k6';
import http from 'k6/http';

import { readCatalogue } from './lib/catalogue.js';
import { apiUrl, constantRate, pick, websiteServerHeaders } from './lib/settings.js';

export const options = {
  scenarios: { pages: constantRate(20, '1m', 'renderPage') },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{page:game}': ['p(95)<300'],
    'http_req_duration{page:home}': ['p(95)<300'],
    'http_req_duration{page:category}': ['p(95)<300'],
    'http_req_duration{page:list}': ['p(95)<300'],
    'http_req_duration{page:search}': ['p(95)<300'],
    'http_req_duration{page:tag}': ['p(95)<300'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const SORTS = ['popular', 'new', 'trending', 'rated'];
const SEARCH_WORDS = [
  'puzzle',
  'racer',
  'dragon',
  'ninja',
  'space',
  'zombie',
  'farm',
  'tower',
  'jump',
];

export function setup() {
  return readCatalogue(5);
}

/** Popular games are read far more often: the cube of a random number favours the top of the list. */
function popularGame(games) {
  return games[Math.floor(games.length * Math.random() ** 3)];
}

function get(path, page, name) {
  const response = http.get(`${apiUrl()}${path}`, {
    headers: websiteServerHeaders(),
    tags: { page, name },
  });
  check(response, { 'status is 200': (answer) => answer.status === 200 });
}

export function renderPage(catalogue) {
  const roll = Math.random();
  if (roll < 0.45) {
    const slug = popularGame(catalogue.games);
    get(`/v1/games/${slug}`, 'game', 'game');
    get(`/v1/games/${slug}/related`, 'game', 'related');
    get(`/v1/games/${slug}/play`, 'game', 'play');
  } else if (roll < 0.6) {
    get('/v1/homepage', 'home', 'homepage');
  } else if (roll < 0.75) {
    const category = pick(catalogue.categories);
    const page = 1 + Math.floor(Math.random() ** 2 * 3);
    get(`/v1/categories/${category}`, 'category', 'category');
    get(
      `/v1/games?category=${category}&sort=popular&page=${page}&pageSize=24`,
      'category',
      'category-games',
    );
  } else if (roll < 0.85) {
    const page = 1 + Math.floor(Math.random() ** 2 * 5);
    get(`/v1/games?sort=${pick(SORTS)}&page=${page}&pageSize=24`, 'list', 'list');
  } else if (roll < 0.95) {
    const word = pick(SEARCH_WORDS);
    get(`/v1/search/suggestions?q=${word.slice(0, 4)}`, 'search', 'suggestions');
    get(`/v1/search?q=${word}&page=1&pageSize=24`, 'search', 'search');
  } else if (catalogue.tags.length === 0) {
    // A catalogue without tags (a small development database): the tag page's share goes to the lists.
    get(`/v1/games?sort=${pick(SORTS)}&page=1&pageSize=24`, 'list', 'list');
  } else {
    const tag = pick(catalogue.tags);
    get(`/v1/tags/${tag}`, 'tag', 'tag');
    get(`/v1/games?tag=${tag}&sort=popular&page=1&pageSize=24`, 'tag', 'tag-games');
  }
}
