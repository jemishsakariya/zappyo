# Prototype Reference

The owner gave a clickable prototype and said: this is the UI/UX to build. This file walks through it screen
by screen and maps every block to the real site: its route, its component, the data it needs and whether
admins can configure it.

- Prototype files: [prototype/](./prototype/README.md)
- Screenshots: [home](./prototype/screenshots/home.png) ·
  [game page](./prototype/screenshots/game-page.png) ·
  [category page](./prototype/screenshots/category-page.png)
- Exact colours, sizes and component specs: [ui-ux-design-system.md](./ui-ux-design-system.md)

> The prototype is one HTML file that switches between three views in memory (`home`, `list`, `game`). The
> real site has a real URL for every view. See [routing-and-rendering.md](./routing-and-rendering.md).

"Data it needs" names resources only. Exact endpoints are in
[../backend/api-design.md](../backend/api-design.md).

---

## 1. The shell (on every page)

| Block in the prototype | Real component | Data it needs | Admin-configurable? |
|---|---|---|---|
| Header: menu button, logo, search, favorites, Log in | `SiteHeader` | Site settings (name, logo), registration on/off | Logo, site name, registration on/off |
| Search box with "Clear" | `SearchBox` → submits to `/search?q=` | — | No |
| Sidebar main links: Home, Recently played, New games, Popular, Favorites | `Sidebar` + `SidebarNav` | Sidebar menu | Yes: items, order, icons, visibility |
| Sidebar "Categories" list with a coloured square and a game count | `SidebarCategories` | Categories shown in the sidebar, with hue, icon and published-game count | Yes: which categories, order, hue, icon |
| Sidebar collapse (232px ↔ 64px) | `Sidebar` | Saved on the device | No |
| Footer: tagline + columns "Games", "Company", "Legal" | `SiteFooter` | Footer menus, site settings | Yes: sections, links, order |

Routes for the main links: `/`, `/recently-played`, `/new-games`, `/popular-games`, `/favorites`. A category
link goes to `/category/{slug}`.

## 2. Home — `/`

Screenshot: [home.png](./prototype/screenshots/home.png). Blocks from top to bottom:

| # | Block in the prototype | Real component | Data it needs | Admin-configurable? |
|---|---|---|---|---|
| 1 | Hero: big artwork, "Game of the week · Category", title, one-line description, "Play now", plays | `Hero` | One featured game: title, slug, primary category, short description, featured image (1280×720), play count | Yes: which game, label text, on/off |
| 2 | Four tiles beside the hero | `HeroSideTile` ×4 | Four games (top of trending, hero game excluded): title, slug, thumbnail, badge | Order and source of the section |
| 3 | "Continue playing" strip with a "History" link | `ContinueCard` in a horizontal strip | Recently played games of this visitor (device, or account when logged in) | Section on/off and title |
| 4 | "Trending now": category chips on the right, dense tile grid with some 2×2 tiles | `SectionHeader`, `Chip`, `TileGrid` of `GameTile` | Trending games (28 in the prototype), six categories for the chips | Yes: title, count, order, which tiles are large, on/off |
| 5 | Ad: `home_leaderboard` 728×90 | `AdSlot` | Placement config | Yes (ad management) |
| 6 | "New this week" strip with "See all" | `GameCard` (16:10) in a horizontal strip | Ten newest published games: title, slug, thumbnail, category, rating | Yes |
| 7 | "Popular categories" cards | `CategoryCard` grid | Eight featured categories: name, slug, hue, game count | Yes: which categories are featured |
| 8 | "Most played" ranked list with "See all" | `MostPlayedRow` grid | Top nine games by plays: rank, title, slug, thumbnail, plays, category | Yes |
| 9 | Intro panel: "Free online games. No downloads, no installs." + "Make games?" with "Submit your game" | `ContentPanel` | Homepage intro text (rich text), link to `/submit-game` | Yes: text; the developer block hides when submissions are closed |

Notes:

- The order, titles and visibility of blocks 3–9 are **homepage sections** managed by admins. The page
  renders whatever list of sections the API returns; it does not hardcode the order.
- "Continue playing" depends on the visitor, so it is a client island. It shows only when there is something
  to continue (the prototype hides it when the list is empty).
- "See all" links go to `/new-games` and `/popular-games`. "History" goes to `/recently-played`.
- The spec also asks for "Recommended games", "Favorite games" and "Promotional banners" on the homepage.
  They are not in the prototype. They are built as extra homepage section types using the same components
  (`TileGrid`, strip of `GameCard`, and a banner based on `ListBanner`).

## 3. List pages

One layout, six variants. Screenshot of the category variant:
[category-page.png](./prototype/screenshots/category-page.png).

Shared blocks:

| Block in the prototype | Real component | Notes |
|---|---|---|
| Breadcrumb "Home / {title}" | `Breadcrumb` | |
| Banner with a tilted colour shape, `h1`, description and the sort switch | `ListBanner`, `SortSwitch` | Sort options: Popular, Newest, Top rated. Not shown on Favorites and Recently played. |
| Grid of games (4:3 thumbnail, title, rating, optional badge, heart mark on favorites) | `GameGrid` of `GameCard` | |
| Empty block with a title, one line and "Browse all games" | Empty state | |
| Ad `category_infeed` 970×90, only when more than six games are listed | `AdSlot` | |

Variants:

| Prototype variant | Real route | Title and description | Banner hue | Extra blocks | Data it needs | Admin-configurable? |
|---|---|---|---|---|---|---|
| Category (`cat`) | `/category/{slug}` | "{Name} Games" + the category's description | The category's hue | Tag pills under the banner, pagination, "About {Name} Games" + FAQ panel | Category (name, description, long description, hue, FAQs, SEO fields), its related tags, paginated games | Yes: everything about the category |
| New (`new`) | `/new-games` | "New Games — The latest games added to the site, newest first." | 135 | Pagination | Paginated games, newest first | Texts and SEO |
| Popular (`popular`) | `/popular-games` | "Popular Games — The games people are playing most right now." | 30 | Pagination | Paginated games by plays | Texts and SEO |
| Favorites (`favs`) | `/favorites` | "Your Favorites — Games you have hearted. Stored on this device until you log in." | 350 | Empty state: "No favorites yet" | Favorite game slugs (device or account) → game cards | No |
| Recently played (`recent`) | `/recently-played` | "Recently Played — Pick up where you left off." | 255 | Empty state: "Nothing played yet" | Recent game ids (device or account) → game cards | No |
| Search (`search`) | `/search?q=…` | "Results for “{query}”" + "{n} games found." | 275 | Empty state: "No games match that search" | Search results for `q`, paginated | No |

The real site adds these list pages, which use the same layout: `/games` (all games), `/trending-games`,
`/tag/{slug}`, `/collection/{slug}`. Their banners (P3-FE-07): `/games` "All Games — Every game on the site,
ready to play in your browser.", hue 200, with the sort switch; `/trending-games` "Trending Games — The
games rising fastest this week.", hue 330.

Notes:

- In the prototype the sort switch changes state in memory. In the real site it is a link that sets
  `?sort=`. The page number is `?page=`. See [seo.md](./seo.md) for canonical rules.
- The prototype's pagination is a static "1 2 3 Next". The real one is driven by the API's `meta`.
- The prototype's category tag pills are a fixed list (`3D`, `Free`, `Mobile`, `Unblocked`, `Classic`). In
  the real site they are the tags most used by games in that category, and each links to `/tag/{slug}`.
- The prototype's category "About" text and FAQ are generated from a template. In the real site they are
  written by admins for each category. If a category has no long description or FAQ, that panel is not
  shown.

## 4. Game page — `/games/{slug}`

Screenshot: [game-page.png](./prototype/screenshots/game-page.png).

### Left column

| # | Block in the prototype | Real component | Data it needs | Admin-configurable? |
|---|---|---|---|---|
| 1 | Breadcrumb "Home / {Category} / {Game}" | `Breadcrumb` | Game title, primary category | Primary category |
| 2 | Player stage | `GamePlayer` inside `PlayerFrame` | Playable game data: game key, active build id, entry point, engine, aspect ratio, orientation, supported devices, capabilities, loading timeout, icon, artwork | Yes: all runtime settings |
| 3 | Action bar: icon, name, "by {developer}", like with count, dislike, favorite, Share, Restart, Fullscreen | `PlayerActionBar` | Like count, the visitor's own vote, favorite state, developer name | Fullscreen support per game |
| 4 | Ad: `game_below_player` 728×90 | `AdSlot` | Placement config, per-game ads on/off | Yes |
| 5 | Info panel: `h1`, meta row (rating, plays, "Updated … ago", engine), description | `GameInfoPanel` | Title, rating, play count, updated date, engine, long description | Yes |
| 6 | "How to play" + "Controls" (key cap + action) | `GameInfoPanel`, `KeyCap` | How-to text, list of controls (`key`, `action`) | Yes |
| 7 | Category pill + tag pills | `TagPill` | Primary category (with hue), tags | Yes |
| 8 | FAQ | `FaqItem` | Game-specific FAQs | Yes |
| 9 | Footer row: "Developer: … · Released …" and "Report a problem" | `GameInfoPanel`, `ReportGameDialog` | Developer name and website, release date | Yes |

### Right column

| # | Block in the prototype | Real component | Data it needs | Admin-configurable? |
|---|---|---|---|---|
| 10 | Ad: `game_sidebar` 300×250 | `AdSlot` | Placement config | Yes |
| 11 | "More like this": six rows | `RelatedPanel` (one link row per game) | Related games: same category first, then trending | Rule only |

### Below both columns

| # | Block in the prototype | Real component | Data it needs |
|---|---|---|---|
| 12 | "Popular right now": tile grid, first tile 2×2 | `PopularStrip` | Sixteen trending games, this game excluded |

### Player states in the prototype

| Prototype state | What it shows | Real state (see [game-player.md](./game-player.md)) |
|---|---|---|
| `idle` | Dimmed artwork, big icon, game name, big "Play" button, device line ("Desktop, tablet and phone" or "Desktop only · keyboard required") | `idle` |
| `loading` | Icon, "Loading {name}… {n}%", progress bar. The prototype fakes the progress with a timer. | `checking` then `loading`, with real progress when the game reports it |
| `playing` | A striped block labelled "sandboxed game iframe · {engine} · games CDN origin" | `playing`: the real sandboxed iframe from the game domain |

The real player adds states the prototype does not have: `error`, `timeout`, `unsupported` (no WebGL,
desktop-only on a phone) and the rotate-your-device prompt.

Things in the prototype that the real page adds or changes:

- The spec also asks for: game features, tips and tricks, screenshots, supported devices, publisher, age
  classification. They are added to `GameInfoPanel` as extra blocks in the same style, shown only when the
  game has that content.
- "Restart" reloads the game iframe. "Fullscreen" makes the player container fullscreen.
- "Share" uses the Web Share API when the browser has it and falls back to copying the link.
- "Report a problem" opens a dialog with the report reasons from the spec; it does not just flip a label.
  Built in P6-FE-08: `ReportProblemButton` at the right end of the footer row opens `ReportGameDialog` (seven
  reasons, optional details and email, the bot check); the player's timeout and error screens open the same
  dialog with "Game not loading" chosen; a sent report closes it with the toast "Report sent. Thank you."
- Like and dislike are real votes saved by the API.

## 5. Differences between the prototype and the real build

| Topic | Prototype | Real build |
|---|---|---|
| Brand | "freeonlinegames", logo mark "fog" | **Zappyo**. Logo and name come from site settings. The owner supplied the logo on 2026-12-05 (`kyp/reference/brand/`); how it is used is in ui-ux-design-system.md. |
| Navigation | One page; views change in memory | A real URL for every view; back and forward work; links can be shared |
| Rendering | In the browser, with Babel at runtime | On the server with Next.js; client code only where it is needed |
| Theme | Light tokens exist, but dark is forced | Both themes work; a switch in the header; choice saved on the device |
| Data | Hardcoded arrays of 42 games and 12 categories | Real data from the API |
| Thumbnails | Striped colour blocks | Real images; the category swatch is only the placeholder |
| Sidebar | Background stops after one screen height on long pages | Background and border reach the full page height |
| Search | Filters the list while typing | A real search page at `/search?q=` backed by the API |
| Sorting and pages | In memory; pagination is a static mock | `?sort=` and `?page=` in the URL; real page links |
| Categories, navigation, footer | Fixed in the file | Managed by admins |
| Homepage order | Fixed | A list of configurable sections |
| Player | Fake progress, a placeholder block instead of a game | Real sandboxed iframe, real states, real errors |
| Ads | Dashed placeholders with slot names | Real ad slots with reserved sizes; in test mode the test provider fills them with dashed "Test ad · slot · size" boxes |
| Icons | Text glyphs (⌂ ↺ ✦ ▲ ♥ ▶ ⛶) | One icon set |
| Interactive elements | Clickable `<div>`s | Real links and buttons |
| Phone layout | Sidebar is always a rail or open panel | Sidebar becomes a drawer below 640px |
| Log in | A button that does nothing | Optional player accounts; the button hides when registration is off |
| Fonts | Loaded from Google Fonts at runtime | Self-hosted with `next/font` |

### Review against the prototype (P3-FE-18, 2026-12-15)

The built home, category and game pages were compared with the three screenshots above in dark, and the
light theme was reviewed by eye (the page baselines in `apps/web/tests/__screenshots__/`). Layout, spacing,
colours, type, component shapes and labels match. Fixed in the review:

- The big Play button on the player now has the filled ▶ icon, as the prototype's "▶ Play".
- Restart and Fullscreen in the action bar show their words beside the icon, as the prototype's "Restart"
  and "⛶ Fullscreen" (they were icon-only).
- The favicons did not exist; they are now made from the owner's icon (ui-ux-design-system.md, "Logo").

The owner's logo sits in the header on both themes, and the accent colours are the logo's purple, yellow and
orange (FE-0008) on every screen. Accepted differences, each with its reason:

| Topic | Prototype | Real build | Why |
|---|---|---|---|
| Numbers on tiles, cards and the hero | A rating and play count on every game | Shown only when the API has them | Section 6: the prototype's numbers are made up |
| Header heart | "♥ 2" | Only the heart, 40×40 | The owner's choice: with no favorites the number's space looked empty (FE-0037) |
| Header search | Centred in the header | Right after the logo, starting where the open sidebar ends | The owner's choice (FE-0037) |
| Header search on phones | A full search box | A 44px pill that opens across the header | "Log in" and the touch sizes fit at 360px (FE-0027) |
| Hero label | "featured key art · 1280×720" placeholder text | The game's real artwork | It labels the placeholder only |
| Loading on page navigation | None (one page) | The current page stays until the next one is ready; client lists show skeletons | No route-level `loading.tsx` where a page can 404 (FE-0013) |
| Personal sections on the home page | "Continue playing" always filled | Hidden while loading, after a failure and when empty | A new visitor never sees an empty block |

Every data block has its three states:

| Block | Loading | Empty | Error |
|---|---|---|---|
| Server-drawn pages (home, lists, search, game page) | The current page stays (FE-0013); islands such as the player load lazily | `EmptyState` in `ListPage`, search with no results; empty home sections are left out | `app/error.tsx`: "Something went wrong" with "Try again" |
| `/favorites`, `/recently-played` | `GameGridSkeleton` | `EmptyState` with "Browse all games" | `ErrorState` with "Try again" |
| Home "Continue playing" and favorites strips | Hidden | Hidden | Hidden |
| Header account corner | A skeleton the size of "Log in" | — | Shows "Log in" |
| Player | The loading screen with progress | — | The error, timeout and unsupported screens |

### Phase review (P3-PL-05, 2026-12-16)

The site was compared again with the three screenshots, this time with a full catalogue (the 40-game demo
seed, `pnpm db:seed:demo`, with real pictures) instead of test data: home, category, game, search and the
404 page at 1440, 820 and 390px wide, the home page in light at every width. The shell, hero, tile grid with
its large tiles, chips, ad slots, strips, category cards, "Most played" list, intro panel, footer, the game
page's two columns, action bar, info panel and "Popular right now" grid match the prototype. Fixed:

- **The player's start screen on a phone.** A 360px-wide stage is about 270px tall for a 4:3 game and 200px
  for a 16:9 one; the big icon, title, Play button and device line need about 300px, so the device line
  (and on 16:9 the Play button's edge) was cut off. On a stage under 320px tall the big icon is now left out
  (a size container query in `game-player-stage.tsx`; the action bar still shows the icon). Test:
  `tests/responsive.spec.ts`, "the player's start screen fits its stage on a phone".
- **Trending chips on a phone.** With six featured categories the chips wrap into two rows 8px apart, so
  the 44px tap areas of the first row were covered by the second row's. On touch screens the rows are now
  10px apart. Test: `tests/home.spec.ts`, "the trending chips keep a whole tap area each when they wrap on a
  narrow phone" (the test catalogue's four chips wrap at 360px).

Accepted, in addition to the table above:

| Topic | Prototype | Real build | Why |
|---|---|---|---|
| HOT and TOP badges | NEW, HOT and TOP from made-up scores | The badge the API gives: `HOT` for the top games by trending, `TOP` for the top games by popularity (12 each by default, settings), `NEW` for 14 days after publishing; one per card in the order HOT, NEW, TOP | Real statistics only (decision 0030, P7-FE-07); the website draws the API's field and decides nothing (a unit test, `features/catalog/lib/ranking-rules.test.ts`, fails on a badge or popularity sort in website code) |
| "Log in" in the header | Always there | Hidden while player registration is off (the default) | FE-0025 |
| Footer links | Collections, Cookie settings | The admin's footer menus; seeded with Games (New, Popular, All games), Company (About us once published, Blog, Contact us, Submit a game) and Legal (once its pages are published); "Cookie settings" is a fixed control after the menus, shown only while a consent tool is chosen (`CookieSettingsButton`, since Phase 5) | Admins manage the menus (P4-FE-11); no collections index page exists yet; `/contact-us` exists since P6-FE-07 and `/submit-game` since P6-FE-01 (admins add the links), and links to `/submit-game` are left out while submissions are closed (P6-FE-06); the cookie settings control came with consent in Phase 5 |
| "More like this" | Six games | Games sharing the primary category or a tag, best first, as many as there are | A real relation only; the demo games have no tags, so a game there shows two or three |
| Player stage shape | 16:9 | The game's own aspect ratio | Set per game in its configuration (P2-AD-14) |
| The developer pages | None: the prototype's "Submit your game" goes nowhere | `/submit-game` (the programme, the form, the uploads), `/submit-game/verify` and `/submit-game/status`, built from the existing tokens and controls (ui-ux-design-system.md section 7.7) | Phase 6 (P6-FE-01 to P6-FE-09) |

## 6. Prototype sample data — do not copy

The prototype makes up its numbers with small formulas so the screens look full. **None of this logic or
data goes into the real site.**

| In the prototype | Why it must not be copied | Real source |
|---|---|---|
| Play counts from a formula (`(i × 7919 + 13) % 4800 …`) | Fake numbers | Real play counts from analytics, through the API |
| Ratings from a formula (3.9–4.9 ★) | Fake ratings. Showing them, or putting them in structured data, would mislead visitors and search engines. | Real votes. A rating is shown only when the API returns one. |
| Like counts as 6% of plays | Fake | Real vote counts |
| "Trending" score from a formula | Fake | The trending calculation in the backend ([../backend/analytics.md](../backend/analytics.md)) |
| Badges: NEW if added in the last 8 days, HOT if trend score > 85, TOP if rating ≥ 4.8 | The idea is fine; the inputs are fake | The API decides the badge from real dates and real statistics with configurable thresholds |
| Game names, developers ("Pinecone Studio", …), engines | Invented | Real catalogue data |
| Descriptions, "How to play", FAQ built from templates | Thin, duplicate content — bad for SEO | Original text written per game by admins |
| Category tags (`3D`, `Free`, `Mobile`, `Unblocked`, `Classic`) | Fixed list | Real tags |
| Default favorites and recently played (`g3`, `g17`, …) | Demo data | Empty until the visitor acts |
| Controls chosen by category | Guesswork | Controls entered per game |

What we **do** copy from the prototype: layout, spacing, colours, type, component shapes, states, wording of
labels and empty states, and the ad slot names and sizes.
