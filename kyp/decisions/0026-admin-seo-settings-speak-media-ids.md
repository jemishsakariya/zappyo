# 0026 — The admin SEO settings speak media ids; the API keeps the storage key

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P4-AD-03, the SEO settings screen) |
| **Affects** | [backend/api-design.md](../backend/api-design.md) (`/v1/admin/seo/settings`), `packages/validation/src/seo/seo.schemas.ts`, [adminpanel/screens.md](../adminpanel/screens.md) (`/seo/settings`) |

## Context

The `seo` settings group keeps its default social image as a media storage key (`defaultSocialImageKey`), as
decision 0004 asks: the database holds keys, URLs are built when read. `GET /v1/admin/seo/settings` gave the
group as stored, so the admin panel would have had to read that key, show an image from it and send a key
back. Everywhere else the admin panel chooses media through the media picker, by id, and the API answers
with a `MediaAssetSummary` (URL, size, alt text). The admin panel never reads storage keys.

## Decision

1. `GET /v1/admin/seo/settings` answers `AdminSeoSettingsSchema`: the group's values with
   `defaultSocialImageMediaId` in place of `defaultSocialImageKey`, the chosen image as a
   `MediaAssetSummary` (`defaultSocialImage`), the site name and tagline the title templates fill (for the
   form's examples), and `updatedAt`.
2. `PUT /v1/admin/seo/settings` takes `SaveAdminSeoSettingsBodySchema`: the same values with the media id.
   The API stores the key of the image's widest WebP variant (the one `mainUrlOf` shows). An image that is
   missing, deleted, not an image or not processed is refused on `values.defaultSocialImageMediaId`.
3. Reading turns the stored key back into its image by the asset's storage prefix (a key lives under
   `media/{year}/{month}/{assetId}/`). A key whose image is gone reads as no image.
4. The stored group, the public `GET /v1/seo/settings` and `/v1/admin/settings/seo` (for `settings.manage`)
   do not change.

## Why

- The admin panel uses one way to choose media everywhere (`MediaFormField`), and the media rules stay in
  the API.
- Storage keys stay out of the browser, as decision 0004 and the admin security rules intend.

## Other options

| Option | Why not |
|---|---|
| Store a media id in the settings group instead of a key | Changes the stored group and the public resolver for no gain to visitors; settings keep keys like the branding group. |
| Let the admin panel read and send the key | Puts storage paths in the browser and needs a second way to show and pick an image. |

## Consequences

- `SeoService.getSettings` and `saveSettings` translate between the two shapes; the settings engine still
  checks and stores the group.
- The branding group (logo, icon, favicon keys) should follow the same pattern when its screen is built
  (Phase 7).

## When to revisit

If settings ever hold several images, a shared "media setting" helper in the settings engine would be
simpler than one translation per group.
