import type { AgeClassification, GameType, PublicGame } from '@zappyo/validation';

import { SITE_LOCALE } from '@/features/catalog';

/*
 * The words the game page writes for a game's facts (kyp/frontend/prototype-reference.md section 4).
 */

/**
 * The engine in the meta row. The way a game is delivered (an external page, a custom set-up) is not an
 * engine a player knows, so those show nothing.
 */
const ENGINE_NAMES: Record<GameType, string | null> = {
  UNITY_WEBGL: 'Unity',
  HTML5: 'HTML5',
  PHASER: 'Phaser',
  GODOT: 'Godot',
  CONSTRUCT: 'Construct',
  PLAYCANVAS: 'PlayCanvas',
  THREEJS: 'Three.js',
  EXTERNAL_IFRAME: null,
  CUSTOM: null,
};

export function engineName(engine: GameType): string | null {
  return ENGINE_NAMES[engine];
}

const AGE_NAMES: Record<AgeClassification, string> = {
  ALL_AGES: 'All ages',
  CHILD_DIRECTED: 'Made for children',
  TEEN: 'Teen',
  MATURE: 'Mature',
};

export function ageName(age: AgeClassification): string {
  return AGE_NAMES[age];
}

/** The language's name in English (`en` → "English"); the tag itself when the browser does not know it. */
export function languageName(tag: string, locale: string = SITE_LOCALE): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/** A release date (`2026-07-14`) as its month: "Jul 2026". */
export function formatReleaseMonth(date: string, locale: string = SITE_LOCALE): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** When the page last changed: its content, or else its publication. */
export function lastUpdatedAt(game: Pick<PublicGame, 'contentUpdatedAt' | 'publishedAt'>): string {
  return game.contentUpdatedAt ?? game.publishedAt;
}
