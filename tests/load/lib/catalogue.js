/**
 * Reads what the load scripts pick from, once, in k6's `setup()`: public game slugs, the ids and play
 * answers of the most popular (game key and build, for the origin check), and the category and tag slugs.
 */
import http from 'k6/http';

import { apiUrl, websiteServerHeaders } from './settings.js';

function dataOf(response) {
  if (response.status !== 200) {
    throw new Error(`${response.request.url} answered ${response.status}`);
  }
  return response.json('data');
}

/** `pages` pages of 48 popular games' slugs, the first 60 games' ids and builds, category and tag slugs. */
export function readCatalogue(pages = 5) {
  const base = apiUrl();
  const params = { headers: websiteServerHeaders() };
  const games = [];
  for (let page = 1; page <= pages; page += 1) {
    const data = dataOf(http.get(`${base}/v1/games?sort=popular&page=${page}&pageSize=48`, params));
    for (const game of data) {
      games.push(game.slug);
    }
  }
  const categories = dataOf(http.get(`${base}/v1/categories`, params)).map(
    (category) => category.slug,
  );
  const tags = dataOf(http.get(`${base}/v1/tags`, params)).map((tag) => tag.slug);
  const gameIds = [];
  const builds = [];
  for (const slug of games.slice(0, 60)) {
    gameIds.push(dataOf(http.get(`${base}/v1/games/${slug}`, params)).id);
    const play = dataOf(http.get(`${base}/v1/games/${slug}/play`, params));
    if (play.buildId !== undefined) {
      builds.push({ gameKey: play.gameKey, buildId: play.buildId });
    }
  }
  if (games.length === 0 || categories.length === 0) {
    throw new Error('The API has no public games or categories: load the large catalogue first.');
  }
  return { games, gameIds, categories, tags, builds };
}
