# UI/UX Design System

This is the consistency document for the public website. Every value here was read from the owner's
prototype ([prototype/free-online-games.dc.html](./prototype/free-online-games.dc.html)). If you build a new
screen with only the tokens and components in this file, it will look like it belongs.

> **Status:** the Phase 1 parts are built: the colour tokens, accents and the Tailwind mapping
> (`packages/ui/src/tokens/`, P1-FE-03); fonts, base rules and the type-scale classes (P1-FE-04); the generic components of 7.3 and 8 in
> `packages/ui/src/components/`, shown in every state at `/internal/gallery` (P1-FE-05). The website's components of
> section 7 were built in Phases 1 to 8 and checked against the code in P8-FE-10. When a value changes in code, change it here in the same commit:
> a unit test compares `tokens.css` with the table in 3.1.

Screenshots of the prototype:
[home](./prototype/screenshots/home.png) ·
[game page](./prototype/screenshots/game-page.png) ·
[category page](./prototype/screenshots/category-page.png)

---

## 1. Design principles

1. **Games first.** Thumbnails are the content. Chrome (header, sidebar, panels) stays calm and dark so the
   colourful tiles stand out.
2. **Playful, not noisy.** Rounded shapes, bold type, a few warm accents. No gradients on chrome, no
   decoration without a purpose.
3. **One look everywhere.** Use tokens, never raw values. Use an existing component before making a new one.
4. **Fast to scan.** Short labels, big hit areas, clear hierarchy: one `h1` per page, sections with `h2`.
5. **Honest.** Ads are labelled. Numbers are real. Badges follow real rules.
6. **Works for everyone.** Keyboard, touch, screen reader, reduced motion, light and dark.

## 2. Brand

| Item | Rule |
|---|---|
| Name | **Zappyo**. Never show "freeonlinegames" or "fog" — those are prototype placeholders. |
| Logo mark | The owner's **icon**: a white "Z" with a dark purple and a yellow-to-orange outline and three yellow spark lines, on a rounded purple square. Used where the full logo does not fit: collapsed sidebar, phone header, loading screen, favicons and app icons. It takes the place of the prototype's rotated square mark. |
| Wordmark | The owner's **full logo**: "Zappyo" in white letters with a dark purple outline and a yellow-to-orange outer outline; the last "o" is an orange play button with three yellow spark lines. The header shows this image instead of the prototype's mark and text wordmark, sized to fill the same space. Never retype the word in a font to imitate it. Where only text is possible (plain-text emails, page titles), write "Zappyo". |
| Logo, favicon, site name | Configurable by admins in settings. Components read them from site settings, never from constants. |
| Tone of text | Plain, short, friendly. "Play now", "See all", "No favorites yet". |

### Brand assets the owner supplies

The brand name is **Zappyo** (confirmed 2026-12-04). The owner supplied the logo on 2026-12-05 and, the same
day, replaced it with a second version. **Only the second version is used.** The original files are kept
unchanged in [../reference/brand/](../reference/brand/README.md).

| # | Asset | Status | Where it is used |
|---|---|---|---|
| 1 | **Full logo** (the word "Zappyo") | **Received** 2026-12-05: `zappyo-logo-full-v2.webp`, 1443×724, transparent background. Work copy trimmed to the artwork: `apps/web/public/brand/zappyo-logo.webp` (251×112) | Header in both themes, admin login, emails |
| 2 | **Full logo** for **light** backgrounds | **Not needed.** The dark purple and yellow-to-orange outlines keep the same file readable on both theme backgrounds (checked) | — |
| 3 | **Icon only** | **Received** 2026-12-05: `zappyo-logo-icon-v2.webp`, 724×724. Its background outside the rounded square is **light grey, not transparent**: the work copy `apps/web/public/brand/zappyo-icon.webp` (P1-FE-11, 128×128) cuts it away with a rounded mask, unless the owner sends a transparent or SVG version | Collapsed sidebar, phone header, loading screen, and the source for every favicon and app icon |
| 4 | **Social sharing image** (1200×630) | **Made by the team** (P4-FE-01, 2026-12-16): `apps/web/public/social-default.png`, the full logo (820 pixels wide) on a radial gradient from the logo purple `#6214B7` to the deep purple `#2C024E`. An image set in the SEO settings replaces it | Shown when a Zappyo link is shared; the default for pages without their own image |

From asset 3 we generate the rest ourselves: `favicon.ico`, the SVG favicon, the 180×180 Apple touch icon and
the 192 and 512 app icons. The owner does not need to make those. 724 pixels is enough for all of them. At
16 and 32 pixels the spark lines may blur; the bold "Z" stays readable.

**Made (P3-FE-18, 2026-12-15):** the rounded square cut from asset 3 (its corners masked, the grey
background gone) is in `apps/web/app/` as Next.js file conventions, so every page links them: `favicon.ico`
(16, 32 and 48 pixels), `icon.png` (32) and `apple-icon.png` (180). Checked by eye at 16 and 32 on dark and
light: the "Z" reads, the sparks blur as expected. Still to come: the SVG favicon waits for a vector logo
(open question 9).

**Moved and added (P4-FE-01, 2026-12-16):** the icons are now in `apps/web/public/` and the metadata builder
links them (Next.js file conventions would override an uploaded favicon), with two new app icons cut the
same way: `icon-192.png` and `icon-512.png`, listed in the web manifest `/manifest.webmanifest`. A favicon
uploaded in settings replaces the built-in ones. The two brand colours that code outside the theme needs
(the manifest's theme colour) are tokens in `@zappyo/ui` (`BRAND_COLORS`, `packages/ui/src/tokens/brand-colors.ts`).

Nice to have, not blocking (open question 9 in the root README): vector (SVG) versions of both logos, which
stay sharp at every size; the icon with a transparent background; and the name of the font in the logo.

### Brand colours

The theme colours come from the logo: **purple, yellow and orange**
([FE-0008](./decisions/FE-0008-brand-colours-from-the-logo.md)). Measured from the logo files:

| Logo colour | Hex | oklch | Token it drives |
|---|---|---|---|
| Purple | `#6214B7` | `oklch(0.43 0.22 297)` | `--acc` and `--accFill` (light theme); the hue of every purple token |
| Deep purple | `#2C024E` | `oklch(0.24 0.12 302)` | `--onWarm` |
| Yellow | `#FCC403` | `oklch(0.86 0.17 90)` | `--acc3` |
| Orange | `#FC6902` / `#F97A00` | `oklch(0.70 0.19 47)` | `--acc2` |

The logo's gradients stay inside the logo; the interface uses flat colours (principle 2).

All logo files are uploaded through the admin settings screen once it exists — none is hardcoded. The seed
data loads the owner's files as the default logo and icon, so every fresh install shows the real brand.

## 3. Colour tokens

Colours are CSS variables. A theme is a set of values for the same variable names. Components use only the
variable (through Tailwind), so they work in both themes without change.

### 3.1 Base tokens

| Token | Role | Dark (default) | Light |
|---|---|---|---|
| `--bg` | Page background | `oklch(0.17 0.04 300)` | `oklch(0.97 0.012 300)` |
| `--surf` | Surface: header, sidebar, cards, panels | `oklch(0.22 0.05 300)` | `oklch(0.995 0.003 300)` |
| `--surf2` | Raised surface: inputs, nav hover/active, key caps, FAQ items | `oklch(0.27 0.055 300)` | `oklch(0.94 0.018 300)` |
| `--line` | Borders and dividers | `oklch(0.31 0.05 300)` | `oklch(0.9 0.02 300)` |
| `--ink` | Main text. Also the fill of "solid" buttons. | `oklch(0.97 0.008 300)` | `oklch(0.23 0.06 300)` |
| `--mute` | Secondary text, meta, placeholders | `oklch(0.76 0.03 300)` | `oklch(0.5 0.04 300)` |
| `--acc` | Brand purple as **text and small marks**: links, active marks, hearts, progress | `oklch(0.70 0.19 300)` | `oklch(0.43 0.22 297)` |
| `--accHi` | Accent text on hover | `oklch(0.70 0.19 300)` (see note) | `oklch(0.36 0.2 298)` |
| `--accFill` | Brand purple as a **background with white text**: Accent button, active like, solid Active tag | `oklch(0.54 0.22 297)` | `oklch(0.43 0.22 297)` |
| `--acc2` | Brand orange, the warm call-to-action: the Play button, HOT badge | `oklch(0.70 0.19 47)` | same |
| `--acc3` | Brand yellow, the highlight: TOP badge, "Game of the week" label | `oklch(0.86 0.17 90)` | same |
| `--onWarm` | Text on `--acc2` and `--acc3` (the logo's deep purple) | `oklch(0.24 0.12 302)` | same |
| `--danger` | Errors: a field's error border and message, a failed state's icon ([FE-0010](./decisions/FE-0010-danger-colour-for-errors.md)) | `oklch(0.7 0.18 25)` | `oklch(0.52 0.19 27)` |
| `--info` | Admin status tone "info": work in progress (In review, Uploading, Invited) | `oklch(0.74 0.13 240)` | `oklch(0.5 0.15 250)` |
| `--success` | Admin status tone "success": done and live (Published, Ready, Active) | `oklch(0.76 0.15 150)` | `oklch(0.48 0.13 150)` |
| `--warning` | Admin status tone "warning": needs attention (Hidden, Needs review) | `oklch(0.82 0.15 80)` | `oklch(0.51 0.13 65)` |

These values follow the logo ([FE-0008](./decisions/FE-0008-brand-colours-from-the-logo.md), 2026-12-05); every text pair passes WCAG AA
in both themes, and the contrast table is in FE-0008. The prototype's original values are listed there too.
Why two purple tokens: on the dark page, purple text must be light to be readable, but white text needs a
darker purple under it. In the light theme both are the logo's own purple.

Note on `--accHi` in dark: the prototype's script set it to a purple darker than the accent, which is
harder to read on a dark page. The prototype's stylesheet sets it equal to `--acc`. We follow
the stylesheet: in dark, hover is shown by the underline, not by a colour change.

### 3.2 Fixed colours

These do not change with the theme.

| Use | Value |
|---|---|
| NEW badge background | `oklch(0.86 0.17 135)` |
| NEW badge text | `oklch(0.25 0.06 140)` |
| Player stage background | `oklch(0.18 0.04 300)` |
| Text on the player stage and on `--accFill` | `#fff` |
| Player idle overlay | `linear-gradient(180deg, rgba(18,11,30,.1), rgba(18,11,30,.75))` over the artwork at 45% opacity |
| Progress track on the player | `rgba(255,255,255,.15)` |

### 3.3 Accent options

The prototype offers five accents. Purple is the default and the Zappyo brand accent, from the logo. The
others let admins pick an accent in settings ("selected theme settings" in the spec): **Accent colour** in
the admin panel's General settings (P8-AD-14) saves `accent` in the `general` settings group (P8-BE-16),
and the root layout sets it as `data-accent` on `<html>` (P8-FE-11, `features/theme/lib/site-accent.ts`).
Purple sets no attribute: its values are the tokens' defaults. The accent is the same for every visitor and
is sent with the page, so no script applies it. Choosing another accent changes only `--acc`, `--accHi` and `--accFill`;
orange and yellow stay, because they are part of the logo. Every accent passes 4.5:1 as text on `--bg`,
`--surf` and `--surf2`, and white on its `--accFill`, in both themes. The four alternatives were re-tuned
from the prototype's values to reach that ([FE-0009](./decisions/FE-0009-alternative-accents-re-tuned-for-contrast.md)).

| Accent | `--acc` (light) | `--accHi` (light) | `--acc` and `--accHi` (dark) | `--accFill` (both) |
|---|---|---|---|---|
| Purple (default, from the logo) | `oklch(0.43 0.22 297)` | `oklch(0.36 0.2 298)` | `oklch(0.70 0.19 300)` | dark `oklch(0.54 0.22 297)`, light `oklch(0.43 0.22 297)` |
| Coral | `oklch(0.54 0.19 30)` | `oklch(0.48 0.19 30)` | `oklch(0.68 0.19 30)` | `oklch(0.56 0.19 30)` |
| Blue | `oklch(0.5 0.18 255)` | `oklch(0.44 0.18 255)` | `oklch(0.66 0.18 255)` | `oklch(0.54 0.18 255)` |
| Violet | `oklch(0.52 0.2 295)` | `oklch(0.46 0.2 295)` | `oklch(0.68 0.2 295)` | `oklch(0.56 0.2 295)` |
| Green | `oklch(0.48 0.15 155)` | `oklch(0.42 0.15 155)` | `oklch(0.64 0.15 155)` | `oklch(0.52 0.15 155)` |

### 3.4 Category colour

Each category has one **hue** (a number from 0 to 359). Two colours are derived from it. The hue is stored
on the category and edited by admins; it is never hardcoded.

| Derived colour | Formula | Used for |
|---|---|---|
| Swatch | `oklch(0.74 0.15 <hue>)` | Sidebar square, chip dot, the tilted shape on category cards and banners |
| Tint | `oklch(0.74 0.15 <hue> / 0.2)` | Category card background, list banner background, category pill |

Hues used in the prototype (seed values for the first categories):

| Category | Hue | Category | Hue |
|---|---|---|---|
| Action | 25 | Casual | 90 |
| Puzzle | 200 | Shooting | 5 |
| Racing | 60 | Multiplayer | 300 |
| Arcade | 330 | Board & Card | 170 |
| Sports | 145 | Adventure | 115 |
| Strategy | 275 | 2 Player | 235 |

Fixed hues for the non-category list pages: New games 135, Popular 30, Favorites 350, Recently played 255,
Search 275.

A thumbnail that has not loaded, or a game with no thumbnail, shows the category swatch as a flat fill. The
prototype's striped fills (`oklch(0.76 0.14 h)` / `oklch(0.72 0.14 h)`, 16px stripes at 135°) are stand-ins
for real artwork and are used only as the loading placeholder.

### 3.5 How tokens reach Tailwind v4

The variables are defined once in `packages/ui` and exposed to Tailwind through `@theme`. The Tailwind names
are the same short names, so there is one vocabulary.

| CSS variable | Tailwind colour name | Example classes |
|---|---|---|
| `--bg` | `bg` | `bg-bg` |
| `--surf` | `surf` | `bg-surf` |
| `--surf2` | `surf2` | `bg-surf2` |
| `--line` | `line` | `border-line` |
| `--ink` | `ink` | `text-ink`, `bg-ink` |
| `--mute` | `mute` | `text-mute` |
| `--acc` | `acc` | `text-acc`, `bg-acc` |
| `--accHi` | `acc-hi` | `hover:text-acc-hi` |
| `--accFill` | `acc-fill` | `bg-acc-fill` |
| `--acc2` | `acc2` | `bg-acc2` |
| `--acc3` | `acc3` | `bg-acc3` |
| `--onWarm` | `on-warm` | `text-on-warm` |
| Fixed: NEW badge background / text | `new-bg` / `new-ink` | `bg-new-bg text-new-ink` |
| Fixed: player stage, progress track | `stage`, `progress-track` | `bg-stage`, `bg-progress-track` |
| Fixed: white (`--on-fill`) | `white` | `text-white` on `bg-acc-fill` and the stage |

Tailwind's default colours, radii and shadows are removed in `theme.css`, so only these names exist (plus
`transparent` and `current`). Radii are `rounded-xs` … `rounded-3xl` and `rounded-pill` (5.2); shadows are
`shadow-tile-hover`, `shadow-icon`, `shadow-press`, `shadow-logo` (5.4). Category colours use
`style={{ '--hue': hue }}` with the utilities `bg-swatch` and `bg-tint`, or `categoryColors(hue)` from
`@zappyo/ui`.

The theme is chosen with `data-theme="dark"` or `data-theme="light"` on `<html>`. See
[decisions/FE-0002-design-tokens-as-css-variables.md](./decisions/FE-0002-design-tokens-as-css-variables.md).

**Rule:** no raw colour value (`#…`, `rgb(…)`, `oklch(…)`) and no default Tailwind palette colour
(`bg-purple-500`) in app code. The only exceptions are the fixed colours in 3.2, which are also tokens in
`packages/ui`.

### 3.6 Theme behaviour

- Both themes ship. The prototype forces dark; the real site has a working switch.
- Order of choice: the visitor's saved choice → the site default set by admins (dark at launch).
- The choice is saved in `localStorage` (`zappyo:theme:v1`) and applied by a tiny inline script before
  first paint, so there is no flash. The server sends the site default on `<html data-theme>`, so without
  JavaScript the default is used (`apps/web/features/theme`).
- The body background changes with a 0.2s transition.

## 4. Typography

| Family | Use | Weights loaded |
|---|---|---|
| **Bricolage Grotesque** (fallback `system-ui, sans-serif`) | All UI and content text | 400, 500, 600, 700, 800 |
| **JetBrains Mono** (fallback `monospace`) | Small labels and meta: "CATEGORIES", "ADVERTISEMENT", counts, key caps | 400, 500 |

Fonts are self-hosted through `next/font/local` from the `@fontsource-variable` npm packages
(`apps/web/lib/fonts.ts`): neither the build nor a page asks Google. Both are variable fonts, so the weights
above are one file each. Text uses font smoothing (`antialiased`). Paragraphs use `text-wrap: pretty`.

In code, each style below is a Tailwind class `text-<style name>` that sets size, weight, letter-spacing
and line-height together (`text-title-section`, `text-meta`, …). Tailwind's own sizes (`text-sm`,
`text-lg`, …) are removed. Where a row allows a range, the class uses the first value; add `font-*` or
`leading-*` for the others. The two mono styles are the classes `label-mono` and `label-mono-xs`, which also
set the mono family and upper case (add `normal-case` for counts). The 11px badge on large tiles is
`text-badge-lg`.

### Type scale

| Style name | Size | Weight | Letter-spacing | Line-height | Used for |
|---|---|---|---|---|---|
| `display-list` | `clamp(32px, 4vw, 48px)` | 800 | −0.04em | 1 | `h1` on list and category pages |
| `display-hero` | `clamp(30px, 3.4vw, 44px)` | 800 | −0.035em | 1 | Hero game title |
| `display-game` | `clamp(28px, 3vw, 38px)` | 800 | −0.035em | 1 | `h1` on the game page |
| `title-intro` | 28px | 800 | −0.03em | 1.05 | Heading of the SEO intro block; game name on the idle player (−0.02em) |
| `title-section` | 24px | 800 | −0.02em | normal | Every section `h2` |
| `title-empty` | 22px | 800 | normal | normal | Empty-state title; rank number in Most played |
| `title-card` | 18px | 800 | −0.01em | normal | Category card name; "How to play", "Controls", "FAQ" inside the game panel |
| `title-small` | 17px | 800 (700 for `h3`) | normal | normal | "More like this", game name in the action bar, "Make games?" |
| `body-lg` | 16px | 400 | normal | 1.65 | Game description |
| `body` | 15px | 400 | normal | 1.45–1.65 | Paragraphs, nav labels (600), card titles (700), FAQ questions (700) |
| `body-sm` | 14px | 400–700 | normal | 1.6 | Footer links, FAQ answers, control descriptions, category nav (500) |
| `meta` | 13px | 400–600 | normal | 1.55 | Plays, rating, breadcrumb, chips (600), tag pills (600), action buttons |
| `meta-sm` | 12px | 400–700 | normal | normal | Sub-labels, small tile label (700) |
| `label-mono` | 11px mono | 400 | 0.08em, uppercase | normal | "CATEGORIES", "GAME OF THE WEEK"; counts (no uppercase) |
| `label-mono-xs` | 10px mono | 400 | 0.1em, uppercase | normal | "ADVERTISEMENT" |
| `badge` | 10px (11px on large tiles) | 800 | 0.04em | normal | NEW / HOT / TOP |

Rules:

- One `h1` per page. Section headings are `h2`. Headings never skip a level.
- Headings are always weight 800. Body text is 400. Interactive labels are 600 or 700.
- Do not add new sizes. Pick the closest style above.

## 5. Spacing, radius, shadow, layers

### 5.1 Spacing

Spacing follows a 2px grid. The values the prototype actually uses:

| Value | Typical use |
|---|---|
| 2px | Gap between sidebar items; gap between a title and its sub-label |
| 4px | Gap inside the sort switch |
| 6px | Gap between action buttons, pagination buttons, label and ad box |
| 8px | Gap between chips and tags; gap between a thumbnail and its title |
| 10px | Gap inside small rows; tile label inset on large tiles |
| 12px | Gap in tile grids and category-card grid; icon-to-label gap in nav |
| 14px | Gap between a section heading and its content; gap in horizontal strips; header gap |
| 16px | Gap in the hero grid and list grid columns; panel padding (small) |
| 18px | Row gap in the list grid |
| 20px | Gap between list page blocks; gap between player column and side column |
| 24px | Top padding of the main area; hero padding; gaps inside the game info panel |
| 28px | Padding of the list banner and the game info panel |
| 32px | Padding and gap of large content panels (SEO intro, About + FAQ) |
| 40px | Gap between page sections |

Page layout:

| Item | Value |
|---|---|
| Header height | 64px, sticky, horizontal padding 16px |
| Sidebar width | 232px open, 64px collapsed, padding 14px 10px |
| Main padding | `24px clamp(14px, 2.5vw, 32px) 0` |
| Content max width | 1400px, centred |
| Footer | Margin-top 24px, padding 36px 0 40px, top border, grid `repeat(auto-fit, minmax(170px, 1fr))`, gap 28px |

### 5.2 Radius scale

| Token | Value | Used for |
|---|---|---|
| `radius-xs` | 6px | Badges, mono eyebrow labels |
| `radius-sm` | 10px | Logo mark, ad slot, action-bar buttons, small thumbnails, tile label on large tiles |
| `radius-md` | 12px | Header buttons, nav items, 56–60px thumbnails, pagination buttons, sidebar ad slot |
| `radius-lg` | 16px | Game card thumbnails, continue-playing card, most-played row |
| `radius-xl` | 18px | Game tiles, category cards, inner hero card |
| `radius-2xl` | 22px | Player frame, game info panel |
| `radius-3xl` | 24px | Hero, list banner, large content panels, empty state |
| `radius-pill` | 999px | Search box, chips, tags, sort switch, Play buttons, round icon buttons |

The prototype also uses a few in-between values. Keep them only in the components listed here: 7px (key
cap), 8px (progress bar), 9px (nav icon square, tile label), 14px (FAQ item, "More like this" row), 20px
(hero side tiles, "More like this" panel), 28px (large game icon on the idle player), 3px (chip dot). New
components must use the scale.

### 5.3 Borders

- Default border: `1px solid var(--line)`.
- Dashed frame (the empty and error states): `1.5px dashed var(--line)`.
- Key cap: `border-bottom: 2px solid var(--line)` only.
- Large game icon on the idle player: `3px solid #fff`.

### 5.4 Shadows

Shadows are rare. Surfaces are separated by colour, not by shadow.

| Name | Value | Used for |
|---|---|---|
| `shadow-tile-hover` | `0 10px 24px -8px rgba(10,15,40,.4)` | Game tile on hover |
| `shadow-icon` | `0 12px 32px -8px rgba(0,0,0,.5)` | Large game icon on the idle player |
| `shadow-press` | `0 6px 0 rgba(0,0,0,.25)` | The big Play button (a "3D key" look) |
| `shadow-logo` | `3px 3px 0 var(--acc3)` | Logo mark |

### 5.5 Layers (z-index)

| Layer | z-index |
|---|---|
| Hovered tile (above its neighbours) | 2 |
| Sidebar (sticky; drawer on phones) | 10 |
| Header | 20 |
| Drawer backdrop and drawer on phones | 30 |
| Dropdowns and popovers | 40 |
| Dialogs | 50 |
| Toasts | 60 |
| Fullscreen player overlay | 70 |

## 6. Breakpoints and responsive rules

Most layouts in the prototype are fluid grids (`auto-fill` / `auto-fit` with `minmax`), so they adapt
without breakpoints. Keep that approach. Breakpoints are only for the shell. In Tailwind they are the only
breakpoints (`theme.css` removes the default ones): `tablet:` (640px), `desktop:` (900px), `wide:` (1400px).

| Name | Width | What changes |
|---|---|---|
| Phone | below 640px | Sidebar becomes a drawer opened by the menu button. The wordmark hides and leaves only the logo mark. The header search is a 44px magnifier pill that opens across the header while it has focus ([FE-0027](./decisions/FE-0027-touch-targets-and-the-phone-header.md)). Action-bar buttons wrap. |
| Tablet | 640px to 899px | Sidebar is the 64px icon rail by default. |
| Desktop | 900px and up | Sidebar is open (232px) by default. This matches the prototype (`innerWidth > 900`). |
| Wide | 1400px and up | Content stops growing at 1400px and centres. |

Rules:

- The visitor's open/collapsed choice for the sidebar is saved on the device.
- The sidebar is sticky under the header and scrolls on its own. **Its background and right border must
  reach the full height of the page.** (In the prototype it stops after one screen. That is a bug, not a
  design.)
- Grids: game tiles `repeat(auto-fill, minmax(<tile>px, 1fr))` with square rows; game cards
  `repeat(auto-fill, minmax(180px, 1fr))`; category cards the same at 180px; most played
  `repeat(auto-fill, minmax(260px, 1fr))`; hero `repeat(auto-fit, minmax(min(100%, 420px), 1fr))`.
- The tile size is one setting (`118px` default; the prototype allowed 90–170px in steps of 4).
- Horizontal strips (Continue playing, New this week) scroll sideways with touch and keyboard; they never
  cause the page itself to scroll sideways.
- The game page is two columns (`flex: 999 1 600px` and `flex: 1 1 300px`) that wrap to one column when
  there is no room.
- Touch targets are at least 44×44px on phones, even when the visible shape is smaller: the `touch-target`
  utility grows the tap area invisibly on touch screens, and controls whose neighbours are too close grow
  themselves (footer links, sidebar rows) or move apart on touch screens (the trending chips' rows are 10px
  apart under `pointer: coarse`) ([FE-0027](./decisions/FE-0027-touch-targets-and-the-phone-header.md)).
- No page scrolls sideways at 360, 768, 1024, 1440 or 1920px (`tests/responsive.spec.ts`).

## 7. Components

Each component lives in `packages/ui` (if generic) or in a feature folder of `apps/web` (if it knows about
games). Names below are the component names to use in code.

### 7.1 Shell

| Component | Spec |
|---|---|
| `SiteHeader` | Height 64px, sticky top, `bg-surf`, bottom border, padding 0 16px, gap 14px. Contents left to right: `SidebarToggle` and `Logo` (together 202px wide from 640px, so the search box starts at 232px, where the open sidebar ends, and stays there in the rail; [FE-0037](./decisions/FE-0037-header-search-beside-the-logo-and-a-plain-heart.md)), `SearchBox` (left, grows to its max width, at least 160px), `HeaderNav`, `FavoritesButton`, `ThemeToggle`, `AccountButton` (only when player registration is on). |
| `HeaderNav` | The header menu's links (admin-made, empty in the seed; not in the prototype). From 640px in the header after the search box: `<nav aria-label="Header">`, links height 40, padding 0 12px, radius 12, 14px/600 `--ink`, hover and current page `bg-surf2`; it takes at most a third of the header row and gives way to the search box's 160px (links beyond that are clipped). Below 640px the drawer lists them as rows under the main links, after a 1px divider. Draws nothing without links. |
| `SidebarToggle` | 40×40, radius 12, `bg-surf2`. Three bars 16×2px, 4px apart, `bg-ink`. `aria-label="Toggle menu"`, `aria-expanded`. |
| `Logo` | The full logo image in a 99×44 box (`object-fit: contain`), or the icon at 34×34 below 640px; the footer shows the full logo in an 81×36 box. Alt text is the site name. The image is the uploaded one from settings, else the work copy in `apps/web/public/brand/`. Links to `/`. |
| `SearchBox` | Max width 520px, height 44px, pill, `bg-surf2`, padding `0 6px 0 16px`, gap 10px. Magnifier icon in `--mute`. Input 15px, no border, transparent. Placeholder "Search games". A "Clear" button appears when there is text: height 32, pill, `bg-line`, 13px. It is a real `<form role="search">` that submits to `/search?q=`. In the header below 640px it is a 44×44 magnifier pill that opens across the header while it has focus (`collapsesOnPhone`, FE-0027). |
| `FavoritesButton` | An `IconButton` link: 40×40, radius 12, `bg-surf2`, a filled 18px heart in `--acc`, `aria-label` "Favorites". Links to `/favorites`. No number on any screen size (FE-0037). |
| `ThemeToggle` | Same shape as `FavoritesButton`, icon only, 40×40. Not in the prototype header; added because the real site has both themes. Shows a sun in dark (switch to light) and a moon in light; `aria-label` "Switch to light theme" / "Switch to dark theme". The choice is saved on the device (`zappyo:theme:v1`) and applied before first paint; without a choice the site's default theme from settings is used. |
| `AccountButton` | The header's account corner, one fixed width (80px) so the header never moves. A visitor sees "Log in": height 40, padding 0 18px, radius 12, **solid**: `bg-ink text-bg`, 14px/700. A signed-in player sees their initial in a 40px circle (`bg-acc-fill`), a link to `/account`. A skeleton until the browser knows which. Hidden when player registration is turned off in settings. |
| `Sidebar` | Sticky at top 64px, height `calc(100vh - 64px)`, own vertical scroll, `bg-surf`, right border, width transition 0.2s ease. Two groups split by a 1px divider (margin 12px 6px): main nav, then "CATEGORIES" label (`label-mono`, padding 4px 10px 8px) and category list. The categories come from the API (P3-FE-06); the main links are the admin's sidebar menus (`GET /v1/navigation`, P4-FE-11). |
| `Drawer` (phone sidebar) | From `packages/ui`: 232px panel from the left over a `bg-stage/70` backdrop, z-index 30, close button at the top ("Close menu"), focus trapped, Esc and a tap outside close it, focus returns to the menu button. Holds the same `SidebarNav`. |
| `SidebarNav` items | Height 42px, padding 0 9px, radius 12, gap 12px, 15px/600. Icon square 28×28, radius 9, `bg-surf2`, icon in `--acc`. Active: `bg-surf2`. Hover: `bg-surf2`. Collapsed: only the icon square shows; the label becomes a tooltip (`title`) and stays as the link's name for screen readers. The rail is detected with a container query on the sidebar, so one markup serves open, rail and drawer. Icons come from `NAV_ICONS` in `packages/ui/src/icons/`. |
| `SidebarCategories` items | Height 38px, same padding and radius, 14px/500. Swatch square 28×28, radius 9, filled with the category swatch (or the category icon on top of it). Name grows; count on the right in 11px mono `--mute`. Active and hover: `bg-surf2`. |
| `SiteFooter` | See layout table. First column: wordmark 19px/800 + tagline 13px `--mute`. Under the tagline, the social menu's links in a wrapping row (gap 4px 12px, same link style), only when there are any. Then link columns: heading 14px/700, links 14px in `--acc`, gap 8px. Columns, links and social links are the admin's menus (`GET /v1/navigation`, P4-FE-11); when the API cannot answer, the footer shows the brand column only. Every menu link (`MenuLink`) to another site is a plain `<a>` with `rel="noopener noreferrer"`; a link opens a new tab only when the admin chose it. |
| `Breadcrumb` | 13px, `--mute`, gap 8px, "/" separators. Links in `--acc`; the current page is plain text in `--ink`. Rendered as `<nav aria-label="Breadcrumb">` with an ordered list. |

### 7.2 Game surfaces

| Component | Spec |
|---|---|
| `GameTile` | Square tile in a dense grid. Radius 18, artwork fills it. Label bar at the bottom: inset 8px, `bg-surf`, radius 9, padding 5px 8px, 12px/700, one line with ellipsis. Optional `Badge` top-left at 8px. Hover: `translateY(-3px) scale(1.03)` + `shadow-tile-hover`, above neighbours. Sizes: `1×1` (default) and `2×2` (featured; spans two columns and two rows). The grid uses `grid-auto-flow: dense`. |
| `HeroSideTile` | The four tiles beside the hero. Radius 20, min-height 150px. Label bar: inset 10px, radius 10, padding 7px 10px, 14px/700. Badge at 10px, 11px text. Hover: lift 3px. |
| `GameCard` | Thumbnail + text below. Thumbnail `aspect-ratio: 4/3` on list pages, `16/10` in the "New this week" strip (card width 220px), radius 16, hover lift 3px. Below: title 15px/700 with ellipsis, and rating on the right (13px `--mute`) or "Category · rating" on a second line. Optional `Badge` top-left at 8px; a 26px round heart marker top-right when the game is a favorite (`bg-surf`, heart in `--acc`; `HeartMarker`, drawn beside the link so an island can add it). The rating is the real share of likes: a 14px thumbs-up and "92%", only when the API gives a rating. |
| `ContinueCard` | Width 250px, padding 10px, radius 16, `bg-surf`, border `--line`, gap 12px. Thumbnail 60×60 radius 12. Title 15px/700, category 12px `--mute`. Round play mark 32px, `bg-acc-fill`, white (white text needs the fill purple, section 3.1). Hover: border becomes `--acc`. |
| `MostPlayedRow` | Padding 8px, radius 16, gap 14px. Rank 28px wide, 22px/800 `--mute`, centred. Thumbnail 56×56 radius 12. Title 15px/700; "plays · category" 13px `--mute`. Hover: `bg-surf`. |
| `RelatedPanel` rows | In "More like this". Padding 6px, radius 14, gap 12px. Thumbnail 72×54 radius 10. Title 14px/700 ellipsis; "rating · plays" 12px `--mute`. Hover: `bg-surf2`. |
| `Badge` | 10px/800, letter-spacing 0.04em, padding 3px 7px, radius 6 (11px and 3px 8px on large tiles). Variants: `NEW` (fixed green pair), `HOT` (`bg-acc2 text-on-warm`), `TOP` (`bg-acc3 text-on-warm`). A game shows at most one badge. The rule that decides the badge comes from the API. `packages/ui` has the `Badge`; on game tiles it is drawn by `GameBadge` (`features/catalog`), which shows only the badge the API gives (NEW today, BE-0013). |
| `Hero` | Min-height 340px, radius 24, artwork fills it, padding 24px, content at the bottom. Inner card: `bg-surf`, radius 18, padding 20px 22px, max-width 420px, gap 10px. Eyebrow: `label-mono`, `bg-acc3 text-on-warm`, padding 3px 8px, radius 6 ("GAME OF THE WEEK · CATEGORY"). Title `display-hero`. Description 15px/1.45 `--mute`. Row: `PlayPill` + "plays" 13px `--mute`. The whole hero is one link to the game. |
| `PlayPill` | Height 44, padding 0 22px, pill, `bg-acc2 text-on-warm`, 16px/800, play glyph + "Play now". |
| `CategoryCard` | Height 96px, radius 18, background = category tint, padding 16px. A 72×72 shape (radius 20, rotated 14°, category swatch) sits at right −14px, bottom −14px. Name 18px/800; "N games" `label-mono` without uppercase. Hover: lift 3px. |
| `SectionHeader` | Row with `h2` (`title-section`) on the left and an optional link on the right ("See all", "History"; 14px/600 `--acc`). Gap to content 14px. |

### 7.3 Controls

| Component | Spec |
|---|---|
| `Button` variants | **Solid** (`bg-ink text-bg`, 700) — Log in, Fullscreen, Submit your game. **Soft** (`bg-surf2 text-ink`, 600) — header and action-bar buttons. **Accent** (`bg-acc-fill text-white`, 700) — empty-state action, active like. **Warm** (`bg-acc2 text-on-warm`, 800) — Play only. **Danger** (`bg-danger text-bg`, 700) — only the confirm of a destructive action ([FE-0014](./decisions/FE-0014-danger-button-for-destructive-confirms.md)). No border on any of them. |
| `Button` sizes | 54px (the big Play: padding 0 34px, 18px, pill, `shadow-press`, hover lift 2px) · 44px (pill) · 42px (pill) · 40px (radius 12) · 38px (radius 10, action bar) · 34px (pill, chips and sort) · 32px (pill, small). |
| `Chip` | Height 34, padding 0 14px, pill, `bg-surf`, border `--line`, 13px/600, gap 8px. Optional 10×10 dot (radius 3) in the category swatch. Hover: border `--ink`. A chip is a link. |
| `TagPill` | Height 32, padding 0 12px, pill, 13px/600, text "# tag". On a surface: border `--line` only. On the page background: `bg-surf` + border. The category pill is the same shape with the category tint as background and weight 700. |
| `SortSwitch` | A pill container (`bg-surf`, padding 4px, gap 4px) holding options of height 34, padding 0 14px, pill, 13px/600. Selected option: `bg-ink text-bg`. Options: Popular, Newest, Top rated. Each option is a link that changes the `sort` query parameter. |
| `Pagination` | `<nav aria-label="Pagination">` (a second one on the same page gets its own label). Centred row, gap 6px. Page buttons 40×40, radius 12, `bg-surf`, 600. Current page: `bg-ink text-bg`, 700, `aria-current="page"`. "Next →" and "← Previous": height 40, padding 0 16px. Every button is a real link to a real page URL. |
| `KeyCap` | Min-width 96px, 12px mono, padding 5px 8px, radius 7, `bg-surf2`, bottom border 2px `--line`, centred. Followed by the action text, 14px `--mute`, gap 12px. |
| `FaqItem` | A native `<details>`. Radius 14, `bg-surf2`, padding 14px 16px. Summary 15px/700 with a "+" in `--acc` on the right (it turns to "−" when open). Answer 14px/1.6 `--mute`, margin-top 10px. Items are 8px apart. |
| `FaqGroups` | The website's FAQ list (`features/faq`): each group's title (`title-card`) over its `FaqItem`s, groups 24px apart; answers through `RichText`. Used on `/faq` (in a 720px column under a neutral `ListBanner`), in the game panel's "FAQ" block and in the category's "About + FAQ" panel; a block with one group shows no group title. |
| `Input`, `Textarea`, `Select` | Height 44 (inputs), radius 12, `bg-surf2`, no border at rest, 15px text, placeholder `--mute`. Focus: the focus ring. Error: 1px border in the error colour and a 13px message below. Labels are 14px/600 above the field. |
| `Select`, open ([FE-0038](./decisions/FE-0038-themed-select-checkbox-and-radio.md)) | A real `<select>` with its list in our look: `bg-surf`, border `--line`, radius 16, padding 6px, 6px from the field, at most 320px high with a slim scrollbar. Options 36px (44px for touch), radius 10, 14px, `bg-surf2` under the pointer or focus; the chosen one 700 with an `--acc` tick at the end. Firefox shows its own list for now. |
| `Checkbox`, `Radio` (FE-0038) | Real inputs, 18px, 1.5px `--mute` border on `bg-surf2`, `--acc` border on hover; radius 6 or round. Chosen: `--accFill` with an `--on-fill` tick or dot; a checkbox for "some of them" shows a bar. Error: `--danger` border. Disabled: 50%. |
| `Menu` | From `packages/ui`, on the Radix dropdown menu: a list of actions or links that opens from a button (`MenuTrigger asChild`). `bg-surf`, border `--line`, radius 12, padding 6px, min width 224px, aligned to the button's end 6px below. Items 36px, 14px/600, `bg-surf2` when highlighted; `MenuLabel` for text that is not an item, `MenuSeparator` between groups. Arrow keys move, Enter chooses, Esc closes and focus returns to the button. Used by the admin user menu. |
| `IconButton` | Round or square soft button, 40×40 (38 in the action bar). Always has an `aria-label`. |
| `FormAlert` | `apps/web/components/form-alert.tsx`: the message at the top of a form, `bg-surf2`, radius 12, 14px. An error is `--danger` text with `role="alert"`; a confirmation is `--ink` with `role="status"`. Used by the account forms, the contact form and the report dialog. |
| `Field` | Wraps one control: label 14px/600 above, gap 6px; below it a 13px hint in `--mute`, or instead the error message in `--danger` ([FE-0010](./decisions/FE-0010-danger-colour-for-errors.md)). The control gets `aria-invalid` and `aria-describedby` pointing at the message. |

### 7.4 Game page

| Component | Spec |
|---|---|
| `PlayerFrame` | A card: radius 22, `bg-surf`, border `--line`, overflow hidden. Top: the stage. Bottom: the action bar. |
| Player stage | `aspect-ratio: 16/9` by default (the game's own aspect ratio wins when set). Background `oklch(0.18 0.03 265)`. |
| Stage — idle | Artwork at 45% opacity, dark gradient on top. Centre column, gap 16px: game icon 112×112 (radius 28, white 3px border, `shadow-icon`), name 28px/800 white, big Play button (a filled ▶ icon and "Play"), device line 13px white at 80%. |
| Stage — loading | Centre column, gap 14px, width `min(320px, 70%)`: icon 72×72 radius 18, "Loading {name}… {n}%" white 700, progress bar 8px high, radius 8, track white 15%, fill `--acc`. When the game gives no progress, the bar is indeterminate and no number is shown. |
| Stage — playing | The game iframe fills the stage. Nothing overlaps it. |
| Stage — error, timeout, unsupported, rotate | Same centre column as loading: icon, a short title, one line of help, and a Retry button where it makes sense. See [game-player.md](./game-player.md). |
| `PlayerActionBar` | Padding 12px 14px, gap 12px, wraps. Left: icon 40×40 radius 10, name 17px/800, "by {developer}" 12px `--mute`. Right, gap 6px, height 38, radius 10: Like (with count), Dislike, Favorite (heart), Share (icon + "Share"), Restart (icon + "Restart") — all Soft; Fullscreen (icon + "Fullscreen") — Solid. Restart and Fullscreen keep the spoken names "Restart the game" and "Play fullscreen" / "Leave fullscreen", which contain the visible words. Active like: `bg-acc-fill`, white. Active dislike: `bg-ink text-bg`. Favorite on: heart filled in `--acc`. Share shows "Link copied" for a moment after use. |
| `GameInfoPanel` | Radius 22, `bg-surf`, padding 28px, blocks 24px apart. Order: `h1` + meta row (rating, plays, updated, engine; 13px `--mute`, gap 16px) + description (16px/1.65, max-width 720px) → two columns "How to play" and "Controls" (`minmax(min(100%, 260px), 1fr)`, gap 24px) → category pill and tag pills → FAQ → footer row with a top border: "Developer · Released" on the left, "Report a problem" link on the right (13px; built in P6-FE-08 as `ReportProblemButton`, passed in as `reportAction`; 44px tall on touch screens). |
| `ReportGameDialog` | `features/game-report` (P6-FE-08): the `Dialog` from `packages/ui` titled "Report a problem", "Tell us what is wrong with {game}." below. A fieldset "What is wrong?" of seven radio rows (44px, `bg-surf2`, radius 12) in the contract's order, then "Details (optional)" (`Textarea`), "Your email (optional)", the bot-check box, and Cancel (Soft) beside "Send report" (Accent) at the end. A refused send shows the form message at the top and keeps the answers; a sent report closes the dialog, focus goes back to the button that opened it, and the toast says "Report sent. Thank you." Opened from the panel's link (no reason chosen) and from the player's timeout, error and set-up-wrong screens ("Game not loading" chosen; fullscreen is left first). |
| `RelatedPanel` | Radius 20, `bg-surf`, padding 16px, gap 10px. Heading 17px/800 "More like this", then up to six rows (as many related games as there are). |
| `PopularStrip` | Section "Popular right now": the same tile grid as Trending, first tile `2×2`. |

### 7.5 Lists and content blocks

| Component | Spec |
|---|---|
| `ListBanner` | Radius 24, padding 28px, background = tint. A 180×180 shape (radius 44, rotated 18°, swatch, 90% opacity) at right −30px, top −40px. Left: `h1` (`display-list`) and description 15px/1.5 in `--ink` at 80%, max-width 640px. Right: `SortSwitch` (not on Favorites or Recently played). |
| `GameGrid` | `repeat(auto-fill, minmax(180px, 1fr))`, gap 18px 16px, of `GameCard`. |
| `TileGrid` | `repeat(auto-fill, minmax(<tile>px, 1fr))`, rows `<tile>px`, dense flow, gap 12px, of `GameTile`. |
| `ContentPanel` | Radius 24, `bg-surf`, padding 32px, a two-column auto-fit grid with 32px gap. Used for the SEO intro block on the homepage and "About + FAQ" on category pages. Paragraphs 15px/1.6–1.65 `--mute`. |
| `RichText` | Styles for CMS and blog content: headings from the type scale, 16px/1.65 body, links in `--acc`, lists, tables with `--line` borders, images with radius 16. Max line length about 720px. Headings `h2`–`h4` carry the anchors a table of contents links to, and leave room above them for the sticky header when jumped to. A table sits in a box that scrolls sideways (focusable, so the keyboard can scroll it); the page never does. An image without its size keeps a 16:9 box and loads lazily. Shown on the gallery's `/internal/gallery/content`. |
| `PostCard`, `PostGrid` | The blog's card: radius 16 (`rounded-lg`), `--line` border that darkens to `--ink` on hover, `bg-surf`. A 16:9 featured image (`bg-surf2` while loading or when there is none), then the category in `label-mono` `--mute`, the title (`title-card`, the link, stretched over the card), the excerpt (`body-sm` `--mute`) and "date · N min read" (`meta` `--mute`) at the bottom. The grid is one column on phones, two from 640px, three from 1024px, gap 20px. |
| `BlogListPage` | `/blog` and a blog category: breadcrumb, a neutral `ListBanner` (no hue), a row of `Chip` category links where the current one is filled `--ink` with `aria-current`, the `PostGrid` or the `EmptyState`, and the `Pagination`. |
| `BlogPostView` | A post: breadcrumb; the category link (`label-mono` `--acc`), `h1` (`display-list`), the excerpt (`body-lg` `--mute`) and "By name · date · Updated date · N min read" (`meta` `--mute`), all within 720px; the featured image (radius 16, up to 960px); then the `RichText` with, from 1024px, "On this page" in a 240px sticky column on the right (above the text on narrower screens; left out under two headings; `h3` and `h4` entries indented); the post's tags as plain "# tag" pills; the author box (`bg-surf2`, radius 16, a round 56px avatar, the name in `title-small`, the bio); "Related posts" as a `PostGrid`. The admin's preview draws the same view under the Preview banner. |

### 7.6 Ads

| Component | Spec |
|---|---|
| `AdSlot` | A label and a reserved box. Label: "ADVERTISEMENT", `label-mono-xs`, `--mute`, 6px above the box. The box reserves the slot's size before anything loads, so the page never jumps. Known slots in the prototype: `home_leaderboard` 728×90, `game_below_player` 728×90, `game_sidebar` 300×250 (max-height 260px, radius 12), `category_infeed` 970×90. Leaderboards are centred with `max-width` equal to their width and radius 10. In test mode the test provider fills the box with a dashed "Test ad · slot · size" box, so it can never be mistaken for a real ad. Full rules: [ads-and-consent.md](./ads-and-consent.md). |

Ads never use game-card styling. A visitor must always be able to tell an ad from a game.

### 7.7 Developer submissions

`features/submissions` (P6-FE-01 to P6-FE-06, P6-FE-09). No prototype screen exists for these; they use the
tokens and controls above.

| Component | Spec |
|---|---|
| `SubmitGamePage` | `/submit-game`: breadcrumb, `h1` (`display-list`), an intro (`body-lg` `--mute`, 720px) and, while open, a "Go to the form" link to `#submission-form`. Then a grid of info cards (`repeat(auto-fit, minmax(min(100%, 320px), 1fr))`, gap 20px; each radius 24, `bg-surf`, padding 24px, `title-card` `h2`, body `--mute`): why publish, supported technologies (from the settings), submission requirements (limits from the settings), technical requirements, how the review works (a numbered list), intellectual property, ads and money, questions (link to the contact form). Then the `submission-guidelines` page (`h2` its title, `RichText`), "Developer questions" (`FaqGroups`, 720px), and the form section (radius 24, `bg-surf`, padding 24px, 32px from 640px) with `h2` "Send us your game". |
| `SubmissionsClosedNotice` | The form's place while closed: the `EmptyState` block without a button. `SWITCHED_OFF`: "Submissions are closed for now"; `TERMS_NOT_PUBLISHED`: "Submissions open soon". |
| `SubmissionDetailsForm` | Four `fieldset`s with a `title-small` legend: "About you", "About the game", "Licensing and ads", "Agreement". `Field` controls; the devices are a fieldset of checkbox rows (44px, `bg-surf2`, radius 12); the two confirmations are the same rows with the error below. The terms link opens in a new tab and says so. Then the bot-check box and "Send and add files" (Accent, 44px). Focus goes to the first field to fix. |
| `SubmitGameFlow` steps | After the form, a step heading (`title-card`, focused when it opens): "Check your email" with the address in `--ink` and "Send the email again"; "Add your game’s files" with the upload areas; then "Your files are in" (waiting for the email) or "Your game is in the review queue", each with a `FormAlert`. |
| `FileUploadArea` | One kind of file: the title (`title-small`, "(optional)" for screenshots), the rules in `meta` `--mute` (type and size from the settings), then a drop zone (radius 12, 2px dashed `--line`, padding 20px 16px, centred; `--acc` border and `bg-surf2` while a file is dragged over) holding a 24px icon, the choose button (a `label` styled as the Soft 40px button, for the visually hidden file input; focus ring on the label when the input has focus) and "or drop it here". A refused file shows a 14px `--danger` message with `role="alert"`. |
| `UploadRow` | A list item: radius 12, 1px `--line`, `bg-surf`, padding 12px 16px. The file name (`body-sm`/600, breaks anywhere) with its size (`meta` `--mute`) at the right; while on its way, a progress bar 8px high, pill, track `--line`, fill `--acc` (`role="progressbar"`, named "Upload of {file}"); one line of status (`meta`, `role="status"`; a failure in `--danger` with `role="alert"`): "Uploading… N%", "Paused at N%.", "The connection dropped. The upload carries on by itself when it is back.", "Uploaded.". The buttons the stage allows (32px, pill): Pause, Resume, Cancel, Try again, Remove, each named with the file for screen readers. |
| `SubmissionVerifyResult`, `SubmissionStatusView` | In a centred card (`DeveloperLinkCard`: radius 24, `bg-surf`, padding 24px, 32px from 640px, up to 720px wide, `h1` `title-section`). The result as an `h2` with one line of `--mute` text. The status page: the game's title (`body-sm` `--mute`) over the status name (`h2`, `title-section`) and its explanation, "Sent" and "Last change" dates, then parts divided by a `--line` rule, each with a `title-card` `h2`: the team's message (`bg-surf2`, radius 12, plain text with its line breaks), the upload areas, the files, the history. |

## 8. States

Every screen and every data-driven block has four states. All four are designed, built and tested.

| State | Rule |
|---|---|
| **Loading** | Skeletons with the same size and shape as the real content: tiles are `bg-surf2` squares with radius 18; cards are a 4:3 block plus two text bars; rows are a square plus two bars. A slow shimmer is allowed; it stops under reduced motion. No spinners for page content. |
| **Success** | The component as specified above. |
| **Empty** | The prototype's empty block: padding 60px 20px, radius 24, dashed border, centred. Title 22px/800, one line of help 15px `--mute` (max-width 380px), and one Accent button (height 42, pill) such as "Browse all games". Texts from the prototype: "No favorites yet — Tap the heart on any game page to save it here." · "Nothing played yet — Games you open will show up here." · "No games match that search — Try a shorter word or browse a category instead." |
| **Error** | Same block shape as empty. Title says what failed in plain words, one line says what to do, and a "Try again" button retries. Never show a stack trace or an error code alone. The admin panel adds an icon above the title (`icon`, 32px, `--mute`) and the request id in small text under the button (`requestId`); the website uses neither. |

Feedback:

- **Toasts** appear bottom-centre on phones and bottom-right on larger screens. `bg-ink text-bg`, radius 12,
  14px/600, shown for about 4 seconds, announced with `aria-live="polite"`. Use them for small confirmations
  ("Added to favorites", "Link copied", "Report sent"). Do not use a toast for an error that needs action.
- **Inline confirmation** is preferred when the control itself can show the result ("Share" → "Link copied").

## 9. Motion

| Motion | Value |
|---|---|
| Hover lift on cards and tiles | `transform 0.15s`: `translateY(-3px)`; tiles add `scale(1.03)` |
| Big Play button hover | `translateY(-2px)` |
| Sidebar open/close | `width 0.2s ease` |
| Theme change | `background 0.2s` |
| Progress bar | `width 0.1s` |

Rules:

- Only `transform`, `opacity`, `width` of the sidebar and colours are animated. Nothing longer than 0.2s.
- No animation on page load. No parallax. No auto-playing carousels.
- With `prefers-reduced-motion: reduce`, all transitions and animations are off.

## 10. Accessibility

- **Contrast:** text meets WCAG AA (4.5:1 for normal text, 3:1 for large text and UI shapes) in both
  themes. Check `--mute` on `--surf` and `--surf2`, and `--acc` links on `--bg`, when a token changes.
- **Focus ring:** every interactive element shows `outline: 2px solid var(--acc); outline-offset: 2px` on
  `:focus-visible`. Never remove the outline without replacing it. (The prototype's search input removes it;
  the real one shows the ring on the pill container.)
- **Keyboard:** everything works with Tab, Shift+Tab, Enter, Space and Esc. Order follows the visual order.
  A "Skip to content" link is the first focusable element. Dialogs and the phone drawer trap focus and
  close with Esc.
- **Semantics:** tiles and cards are real links (`<a>`), not clickable `<div>`s. Buttons are `<button>`.
  The sidebar is `<nav aria-label="Main">`, the page content is `<main>`.
- **Names:** icon-only buttons have `aria-label`. Toggle buttons use `aria-pressed`. The sidebar toggle uses
  `aria-expanded`.
- **Images:** game artwork has `alt` text (the game title). Inside a tile or card the link already says the
  title, so the artwork there has `alt=""` ([FE-0023](./decisions/FE-0023-game-images-pick-their-media-variant.md)).
  Decorative shapes have `alt=""` or are CSS.
- **Touch:** targets are at least 44×44px on phones (`touch-target`, section 6), and no neighbour covers them.
- **The game iframe** has a `title` ("{game title} game"). A visible control lets keyboard users leave the
  game and exit fullscreen.
- **Links in text:** a link inside running text is underlined at rest, not only on hover, so it does not
  rely on colour ([FE-0011](./decisions/FE-0011-text-links-are-always-underlined.md)).
- **Language:** `<html lang>` is set. Text can be zoomed to 200% without loss.

## 11. Icons and images

- **Icons:** one icon set only — `lucide-react` (the shadcn/ui default). Size 16px in buttons, 14px in small
  marks, stroke in `currentColor`. The prototype's text glyphs (⌂ ↺ ✦ ▲ ♥ ▶ ⛶) are replaced by matching
  icons. Sidebar nav icons are chosen by admins from the allowed icon list.
- **Game images** come from the API in these roles: icon (square), thumbnail (4:3), featured image (16:9,
  1280×720 for the hero), screenshots. Always rendered with `next/image`, with `sizes` set and width and
  height reserved. Formats AVIF and WebP with a fallback.
- **Corners:** the image takes the radius of its component. Never a different radius on the image.
- **Artwork fills the tile** (`object-fit: cover`). Text is never baked into a thumbnail by us; the title is
  always real text in the label bar.

## 12. Do and do not

| Do | Do not |
|---|---|
| Use tokens (`bg-surf`, `text-mute`, `radius-lg`). | Write a raw colour, size or radius that is not in this file. |
| Reuse a component from `packages/ui` or the feature folder. | Build a second version of a card, chip or button. |
| Keep Play warm orange (`--acc2`) and nothing else. | Use `--acc2` for ordinary buttons. |
| Keep one badge per game. | Stack badges or invent new badge colours. |
| Label every ad and reserve its size. | Style an ad like a game or place it where a mis-tap is likely. |
| Build loading, empty and error states with the screen. | Ship a screen that only has the success state. |
| Make cards and tiles real links. | Attach `onClick` to a `<div>`. |
| Show real numbers from the API. | Show made-up plays, ratings or counts. |
| Test both themes and a phone width. | Test only dark on desktop. |

## 13. Adding to the design system

1. Check this file and `packages/ui` first. The thing may exist.
2. If something new is truly needed, design it from the tokens above.
3. Add it to `packages/ui` (or the feature folder), with all its states.
4. Add it to this file in the same commit: name, sizes, states.
5. If it changes a token or breaks from the prototype, write a decision record in
   [decisions/](./decisions/README.md).

The admin panel uses the same tokens with its own layout rules: see
[../adminpanel/ui-ux.md](../adminpanel/ui-ux.md).
