/** The banner hue of every tag page: tags have no colour of their own. */
export const TAG_HUE = 240;

/** The banner hue of every collection page: collections have no colour of their own. */
export const COLLECTION_HUE = 290;

/** A tag page's title: "{Name} Games". */
export function tagTitle(name: string): string {
  return `${name} Games`;
}

/** The banner's line: the tag's own description, or a plain line when it has none. */
export function tagTagline(tag: { name: string; description: string }): string {
  const description = tag.description.trim();
  return description === ''
    ? `Free ${tag.name.toLowerCase()} games to play in your browser.`
    : description;
}

/** The banner's line on a collection page. */
export function collectionTagline(gamesCount: number): string {
  return gamesCount === 1
    ? 'One game, picked by our team.'
    : `${String(gamesCount)} games, picked by our team.`;
}
