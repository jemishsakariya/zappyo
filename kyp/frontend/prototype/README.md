# Prototype Files

These are the owner's original prototype files, kept unchanged. They show the UI/UX the owner wants.

**They are a reference only. They are not production code.** Do not copy code from them into the app, and
do not edit them. The real site is built with Next.js from the specs in
[../ui-ux-design-system.md](../ui-ux-design-system.md) and
[../prototype-reference.md](../prototype-reference.md).

## What is here

| File | What it is |
|---|---|
| `free-online-games.dc.html` | The prototype: one HTML file with the page template, the styles and a script with sample data and view logic. Original name: "Free Online Games.dc.html". |
| `support.js` | The small runtime the prototype needs to render. Generated code; do not read it for design. |
| `screenshots/home.png` | The home view, full page, 1440px wide |
| `screenshots/game-page.png` | The game view (idle player), full page |
| `screenshots/category-page.png` | The category list view (Puzzle), full page |

## How to open it

1. Keep `free-online-games.dc.html` and `support.js` in the same folder.
2. Open the HTML file in a browser.
3. **You need an internet connection.** The page downloads React, ReactDOM and Babel from `unpkg.com`, and
   the fonts from Google Fonts, when it opens. Without them the page stays blank.

If the page cannot reach `unpkg.com`, use the screenshots instead.

## What you can do in it

- Click a game to open the game view. Press **Play** to see the loading bar and then the "playing"
  placeholder.
- Click a category, "New games", "Popular", "Favorites" or "Recently played" in the sidebar to open a list.
- Type in the search box to see search results.
- Use the menu button to collapse and open the sidebar.
- Favorites and recently played are saved in the browser's `localStorage` under the key `fog-proto-v1`.

## Prototype settings

The prototype has three settings (they are props of the design component, set by the design tool that made
it, not buttons on the page):

| Setting | Values | Default | Meaning |
|---|---|---|---|
| `accent` | `Purple`, `Coral`, `Blue`, `Violet`, `Green` | `Purple` | The brand accent colour |
| `showAds` | `true`, `false` | `true` | Shows or hides the ad placeholders |
| `tileSize` | 90 to 170 px, in steps of 4 | 118 px | The size of one square in the tile grids |

## Things to know before trusting what you see

- The brand "freeonlinegames" and the "fog" logo are placeholders. The product is **Zappyo**.
- Dark theme is forced. Light theme colours are defined in the script (`THEMES.light`) but not shown.
- All games, play counts, ratings, developers and texts are made up by formulas in the script.
- Thumbnails are striped colour blocks, not real artwork.
- On long pages the sidebar background ends after one screen height. That is a bug in the prototype.
- Nothing is saved to a server. There is no real game, only a placeholder block.

The full list of differences between the prototype and the real build is in
[../prototype-reference.md](../prototype-reference.md).
