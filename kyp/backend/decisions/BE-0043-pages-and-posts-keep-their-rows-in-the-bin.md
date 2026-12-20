# BE-0043 — Pages and posts keep their rows in the bin

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Decided by** | Team, while building P8-BE-15 |
| **Affects** | `packages/database/prisma/migrations/20261218100000_keep_binned_page_and_post_rows`, `apps/api/src/modules/pages`, `apps/api/src/modules/blogs`, [../database-design.md](../database-design.md) sections 3 and 8, [../api-design.md](../api-design.md) (pages, blogs) |

## Context

P8-BE-15 gives CMS pages and blog posts a bin with restore, as games have (P2-BE-09), so the admin panel can
offer **Undo** and a **Bin** screen (P8-AD-11). Both were already soft-deleted (`deleted_at`), but P4-BE-01
had decided that a page or post "cannot be restored": the trigger on `deleted_at` deleted every row that
points at it without a foreign key, in one step: its SEO override (`seo_metadata`), its SEO report rows, the
menu items that link to a page, and its revisions (`content_revisions`). A restore would bring back a page
without its history or SEO fields, and an Undo would quietly lose them.

## Decision

1. **A page or post in the bin keeps what belongs to it:** its revisions and its SEO override. A post also
   keeps its tags and its own related list (those have foreign keys and were never deleted on a soft
   delete). A restore brings them back with it.
2. **What other places hold about it still goes when it is binned:** the menu items that link to a page (a
   menu must not point at a page that is not there, and the menu screen refuses to save one that does), its
   SEO report rows (the next report run rebuilds them), and, for a post, its place in other posts' related
   lists (the service already removed it). A restore does not put these back: the admin adds the page to a
   menu again if it belongs there.
3. **How:** migration `20261218100000_keep_binned_page_and_post_rows` drops the two triggers
   `content_pages_soft_deleted_rows_pointing_at` and `blog_posts_soft_deleted_rows_pointing_at` and adds
   `content_pages_binned_links_to_it` and `blog_posts_binned_links_to_it`, which call the new
   `item_binned_delete_links_to_it(seo_type, link_type)`: it deletes the report rows and the menu items of
   the item only. A page or post deleted for good (`DELETE`) keeps the old trigger that deletes every row.
   The applied migration of P4-BE-01 is not edited.
4. **A restored page or post comes back as a `DRAFT` with no schedule.** It was off the website while in
   the bin, so the admin decides again when it goes public; `publishedAt` stays, as for an unpublish.
5. **No purge.** Pages and posts stay in the bin until restored; there is no "delete forever" for them, as
   their rows are small (games are purged after 30 days because their builds hold files).

## Consequences

- The rows deleted by the old trigger for pages and posts binned before this migration are gone: such an
  item comes back without its revisions and SEO override (its next save starts the history again at 1).
- `content_revisions` and `seo_metadata` may hold rows of an item in the bin. Every read goes through the
  item's own live row first (the revision routes answer `404` for a page in the bin), so nothing shows them.
- The migration only drops and creates triggers and a function: no row is touched, and the old API keeps
  working on the new schema (it never restores, so the kept rows only wait).
