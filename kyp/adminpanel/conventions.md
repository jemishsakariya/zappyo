# Admin Panel — Conventions

Admin-specific code rules. They add to the root [../conventions.md](../conventions.md) and never replace it.

The admin panel has 98 routes (`page.tsx` files, 2026-12-17). They must all feel like one product and be
built the same way. So there is **one pattern for lists, one for forms and one for destructive actions.**
Learn these three and you can read any screen.

## 1. Data fetching

- **All calls go through one client:** `services/api-client.ts`. No `fetch` anywhere else.
- The client:
  - calls the same origin under `/api/v1/admin/…`, with cookies included;
  - adds the `X-CSRF-Token` header to every `POST`, `PATCH`, `PUT` and `DELETE`;
  - unwraps `{ data, meta }` on success;
  - turns `{ error }` into a thrown `ApiError` with `code`, `message`, `details`, `requestId` and `status`
    (plus `NETWORK_ERROR` and `UNEXPECTED_RESPONSE` for answers that never reached an API error body);
  - on `401 UNAUTHENTICATED`, signals the session layer, which opens the **Sign in again** dialog on top of
    the page (roles-and-permissions.md section 7), and sends nothing more except signing in until
    `resumeSession()`;
  - signals `onActivity` for every other answer, which restarts the idle warning's count;
  - signals `onForbidden` once for every change (`POST`, `PATCH`, `PUT`, `DELETE`) refused with
    `403 FORBIDDEN`: `PermissionChangeReload` (`features/auth`, in the panel layout) shows "You are no
    longer allowed to do this." and loads the session again (roles-and-permissions.md section 6). A read
    refused with `403` and a `403 CSRF_FAILED` are not signalled.
- Reads use `apiClient.get(path, ItemSchema)` or `apiClient.list(path, ItemSchema, { query })`; changes use
  `apiClient.send('PATCH', path, ItemSchema, { body })` or `apiClient.sendWithoutData('DELETE', path)`.
  Paths start after `/api/v1/admin`.
- **Responses are typed from the shared Zod schemas** in `@zappyo/validation`. Never write a response type by hand.
- **Server state lives in the query cache** (see
  [AD-0007](./decisions/AD-0007-tanstack-query-for-server-state.md)). Do not copy server data into `useState`.
- **Query keys** are built by one small factory per feature, so invalidation is predictable:

```ts
// features/categories/api/categories.queries.ts
export const categoryKeys = {
  all: ['categories'] as const,
  tree: () => [...categoryKeys.all, 'tree'] as const,
  detail: (categoryId: string) => [...categoryKeys.all, 'detail', categoryId] as const,
};
```

- After a successful change, put the item the API returned in its detail key (`setQueryData`), or invalidate
  the keys the change affects; most hooks do both. Never change the cache before the API has answered (an
  optimistic update) unless a plan step asks for it: the sortable lists, which save a new order and snap
  back if refused, are the one case (`components/sortable/use-saved-order.ts`).
- The UI switches on `error.code`, never on `error.message`.

## 2. The list-screen pattern

Every table screen uses the shared `DataTable` from `components/data-table`. Ordered lists use
`SortableList` or `SortableTree` instead (the categories tree, the homepage sections, menus, FAQs), and the
media library its grid (`MediaBrowser`).

Rules:

1. **Pagination, sorting, filtering and search are done by the server.** The table never loads "everything".
2. **Table state lives in the URL** ([AD-0003](./decisions/AD-0003-table-state-lives-in-the-url.md)):
   `?page=2&pageSize=24&sort=-updatedAt&status=PUBLISHED&q=racing`. This makes links shareable and the Back
   button work. Use the `useUrlTableState` hook; do not read `searchParams` by hand. The one exception is a
   list inside a dialog, such as the media picker: the URL belongs to the page behind it, so the list keeps
   the same state in the component with `useLocalTableState` (same schema, same rules, gone when the dialog
   closes).
3. The query parameters match the API rules in [../api-design.md](../api-design.md) exactly, so the URL state
   can be passed straight to the list endpoint after validation.
4. Changing a filter or the search text resets `page` to 1. Search input is debounced (300 ms). A filter
   with a default in the schema (the games' `deleted=exclude`) counts as set, with a chip and "No games match
   these filters", only when it differs from that default.
5. Columns are defined in `<feature>.columns.tsx` as `DataTableColumn<Row>[]`. A column says: header, how to
   render the cell, the API sort field if it can be sorted, alignment, the width below which it hides, and
   its place in the phone card (`title`, `status`, `field`, `hidden`).
6. **Row actions** sit in a menu at the end of the row. The most common action is also the row click (open
   the editor).
7. **Bulk actions** appear in a bar when rows are selected. Selection covers the current page only. An
   action asks first (`confirm`) or opens a dialog of its own for a value it needs (the games list's Set
   category); such an action resolves `false` when its dialog is cancelled, and the rows stay selected.
8. Every list has the four states: skeleton rows while loading, the table, an empty state (different text
   for "nothing yet" and "no results for these filters"), and an error state with a Retry button.

An illustration of the pattern (the real categories screen is a tree; `features/tags/components/tags-screen.tsx`
and `features/collections/components/collections-screen.tsx` are real list screens):

```tsx
/** Categories list screen. */
export function CategoriesScreen() {
  const tableState = useUrlTableState(CategoryListQuerySchema);
  const categories = useCategories(tableState.params);
  const canManage = useCan('categories.manage');

  return (
    <>
      <PageHeader
        title="Categories"
        actions={canManage && <Button asChild variant="accent"><Link href={routes.newCategory()}>New category</Link></Button>}
      />
      <DataTable
        label="Categories"
        subject="the categories"
        columns={categoryColumns}
        query={categories}
        state={tableState}
        getRowId={(category) => category.id}
        getRowLabel={(category) => category.name}
        searchLabel="Search categories"
        emptyTitle="No categories yet"
        emptyHint="Create the first category to group your games."
      />
    </>
  );
}
```

## 3. The form pattern

Every create and edit form uses React Hook Form with the **same Zod schema the API uses**
([decision 0006](../decisions/0006-zod-schemas-are-the-single-contract.md),
[AD-0004](./decisions/AD-0004-one-form-pattern-with-stale-update-handling.md)).

The sign-in and account-security forms (sign in, two-factor code, forgot and reset password, change
password, turn two-factor on or off, new recovery codes; `features/auth`) are not create or edit forms: they
have no saved item, no "Unsaved changes", no stale update and no guard. They use React Hook Form with the
shared schema's `zodResolver` and the `Field` of `@zappyo/ui` directly; a failure that belongs to no field
shows in one alert (checked in P8-AD-08). Every other form follows the rules below.

Rules:

1. `useAppForm(schema, defaultValues)` makes the form with its resolver from the shared schema
   (`CreateCategoryBodySchema`, `UpdateCategoryBodySchema`), and `<AppForm form label onSave>` wraps the fields.
   Never write a second set of validation rules in the admin app, and never call `useForm` directly.
2. Use the shared field components from `components/form` (`TextField`, `NumberField`, `SecretField`,
   `TextareaField`, `SlugField`, `SelectField`, `MultiSelectField`, `RadioField` (a few choices that each
   need a line of help; an option's optional `sample` is a small picture before its label, such as the
   accent colours' swatches, hidden from screen readers because the label names the choice), `SwitchField` (and the bare `Switch` for an on/off that saves at once, such as a
   list row's show/hide, P3-AD-02), `CheckboxField`,
   `DateTimeField`, `MediaFormField`, …) and `RichTextField` from `components/rich-text` (pass `tables`
   where the content type allows tables), grouped with `FormSection`. They handle the label,
   "(required)", hint, error text and accessibility wiring. Show stored rich text only with
   `RichTextViewer` from the same folder. `MediaFormField` is `MediaField` (`components/pickers`) inside a
   form: its value is the chosen file's `MediaAssetSummary` or `null`, so the form can show it, and the
   save sends its `id`; `minSize` adds a warning (not an error) when the chosen image is smaller than
   advised. `MediaListFormField` is an ordered list of files in a form (the game's screenshots): add from
   the media library, remove, reorder; the value is the list of `MediaAssetSummary`. A conflict the API reports for one field (`409 ALREADY_EXISTS`, `409 SLUG_TAKEN`)
   goes on that field with `conflictAsFieldError(error, field, code)` inside `onSave`.
   Outside a form too, a dropdown, checkbox or radio button is `Select`, `Checkbox` or `Radio` of `@zappyo/ui`,
   never a raw one (FE-0038).
3. **Save feedback is always the same:**

   | Moment | What the user sees |
   |---|---|
   | Nothing changed | Save button disabled |
   | Changed, not saved | Save button enabled, "Unsaved changes" text in the action bar |
   | Saving | Button shows a spinner and "Saving…", fields stay editable but cannot be submitted twice |
   | Saved | Toast "Saved" (or `savedMessage`, such as "Category saved"), the form resets to the saved values |
   | Validation error from the server | Field errors placed on the right fields from `error.details`, focus moves to the first one |
   | Other error | An error banner above the form with the message and the request id |

   `Ctrl/Cmd + S` saves when there are changes. `AppForm` does all of this; a screen only passes `onSave`.

4. **Unsaved-changes guard.** If the form is dirty and the user navigates away, closes the tab or switches
   tab inside the game editor, ask before losing the changes. `AppForm` does this with
   `useUnsavedGuard(isDirty)`: the browser asks on closing or reloading the tab, a confirm asks on a link
   inside the panel and on Cancel. The browser's Back button cannot be held in the App Router.
5. **Stale updates.** An edit form sends the `updatedAt` it loaded. If the API answers `409 STALE_UPDATE`,
   show the stale-update dialog: "Someone else saved this while you were editing." The user can
   **reload** (lose their changes) or **copy their changes** and reload. Never overwrite silently.
6. Slugs are generated from the title until the user edits the slug by hand. After the item is published,
   changing a slug shows a warning that a redirect will be created (`SlugField`'s `isPublished`: "This is
   live on the website. Saving a new slug moves it to a new address, and the old address redirects to it.").
7. Create and edit use the **same form component** with a `mode` prop. Do not build two forms.
8. Long forms are split into sections, or into tabs for the game editor. Each tab saves on its own.
   **As built (P2-AD-11):** a game editor tab is a page under `app/(panel)/games/[gameId]/<tab>/`, inside
   `GameEditorShell` (the layout), and is listed in `BUILT_TABS` (`features/games/lib/editor-tabs.ts`)
   from the step that builds it. It reads its game with `useGameEditor()` (`{ game, canEdit }`), shows its
   fields read only when `canEdit` is false, and after a save puts the returned game in
   `gameKeys.detail(id)` and marks `gameKeys.publishCheck(id)` out of date. The warning dots come from
   `GET …/publish-check` through `requirementTab`: change that map when a requirement moves to another tab.
   **As built (P4-AD-02, P5-AD-07):** `canEdit` is decided per tab by `tabEditRule` (`editor-tabs.ts`):
   `games.edit` for every tab, `games.edit` or `seo.manage` for the SEO tab (decision 0025 point 3), and
   `games.edit` or `ads.manage` for the Advertising tab.
   **As built (P2-AD-12):** the Basic tab (`GameBasicForm`) is the pattern for the next tabs: its schema
   takes each field from `UpdateGameBodySchema.shape`, an empty optional box is mapped to `null` before the
   shared schema checks it, the save sends every field of the tab with the `updatedAt` it loaded, and
   `onReloadLatest` reads the game again (`useFetchLatestGame`).
9. Fields the user may not edit (no permission) are shown read-only, not hidden, so the screen still makes
   sense. **As built (P2-AD-12):** every field takes `readOnly`, and `AppForm`'s `readOnly` drops the Save
   bar and `Ctrl/Cmd + S`. Pickers that would read a list only to add to it (the tag search) are not
   drawn read only, so a viewer makes no request it may be refused.
10. **Choosing catalogue items in a form.** `CategoryField` (`CategoryPicker`: categories by their path,
    one primary, the first added primary and the next one promoted when the primary is removed) and
    `TagField` (`TagInput`: a debounced tag search, the chosen tags as removable chips) live in
    `components/form/catalogue-fields.tsx`, over the pickers and their own calls in `components/pickers/`
    (P2-AD-12). A value the stale-update dialog cannot name by itself is named with `AppForm`'s
    `valueText`; chosen items with a `name` (tags) are named already.

## 4. The destructive-action pattern

A destructive action is anything hard to undo: delete, archive, unpublish, merge, activate a different build,
reject a submission, turn all ads off.

Rules:

1. **Always confirm** with the shared `ConfirmDialog`. The dialog says exactly what will happen and to which
   item, in plain words: "Hide 'Car Racing'? It will disappear from the website right away."
2. The confirm button names the action and what it acts on ("Hide game", "Delete 3 games", "Restore
   revision", "Turn off two-factor"), never just "OK" or a bare verb ("Hide"). Dangerous confirms use the
   danger style.
3. **High-impact actions need typing** the item name or the word shown: permanent delete, merge, emergency
   ad disable, a robots rule that blocks the whole site. A form save that needs such a confirm asks from its
   `onSave` and throws `SaveCancelledError` (`components/form`) when the admin declines: the form keeps its
   changes, with no banner and no toast (P4-AD-05).
4. **Soft delete where the data model allows.** Games, pages and blog posts have a bin. Their delete is
   **Move to bin**: it asks first, and the toast offers **Undo**. The **Bin** screens (`/games/trash`,
   `/pages/trash`, `/blog/posts/trash`) list what is in the bin with **Restore**, and need the permission
   that deletes the item (P2-AD-22, P8-AD-11). A restored game comes back as it was. A restored page or
   post comes back as a draft, as it was off the website while in the bin; a page also has to be added to
   its menus again. A restore whose slug another item took meanwhile says so and restores nothing. Their
   words live in `features/games/lib/game-bin.ts` and `lib/content-bin.ts`.
5. Things that cannot be undone say so in the dialog: "This cannot be undone."
6. If the API refuses (for example, a category still has games), show the reason and the way forward
   ("Move its 12 games to another category first"), not just "Error".
   When the action needs a choice (the category that receives the games), put the field inside the
   `ConfirmDialog` (`children`) and keep the confirm button off with `confirmDisabled` until it is made, or
   while something blocks the action (a category with subcategories says so and offers no confirm).
7. Focus goes back to the button that opened the dialog. A dialog opened from a row menu gets that
   button from `RowAction.onSelect(opener)` and passes it as `returnFocusTo`; when the action removed the
   row, `fallbackFocusTo` takes focus instead (the page heading, through `PageHeader`'s `headingRef`).
   `DataTable` takes `fallbackFocusTo` too, for the confirm dialogs of its row actions (a deleted row).
8. Every destructive action is recorded in the audit log by the API. The UI does not need to do anything
   extra, but it must send the reason when the API asks for one.

## 5. Permission gating

Permission names come from the canonical list in
[../backend/auth-and-permissions.md](../backend/auth-and-permissions.md). Details of what each one unlocks
are in [roles-and-permissions.md](./roles-and-permissions.md).

| Tool | Use it for |
|---|---|
| `requirePermission('games.edit')` | In a page file (server), from `@/lib/permissions.server`. Redirects to `/no-access` if the user lacks it. Returns the session. |
| `useCan('games.publish')` | In a component. Returns a boolean. |
| `<Can permission="games.delete">…</Can>` | Wrap a button or section that should disappear. `fallback` shows something else instead. |
| `{ allOf: [...] }`, `{ anyOf: [...] }` | Any of the above can take several permissions instead of one. |
| `permission` field in `lib/navigation.ts` | Hides a sidebar item. |

Rules:

- **Hide actions the user cannot do.** Do not show a button that will always fail.
- **Never rely on hiding.** If the API answers `403`, show the "not allowed" message and do not retry. A
  refused change also reloads the session by itself (section 1, `onForbidden`): a screen adds nothing.
- Do not check role names in code (`if (role === 'Super Admin')`). Always check a permission.

## 6. Toasts and messages

- Success: a short toast, past tense, names the thing: "Category saved", "Build activated". Call
  `toast.success(…)` from `components/feedback/toast-store.ts`; it works outside components too.
- Failure of an action the user just took: a toast with the message, plus "Details" showing the request id
  (`toast.error(error)`). Inside a `ConfirmDialog` the reason shows in the dialog instead.
- Failure to load a screen: the error state inside the page, not a toast.
- Long-running work (build processing) is never a toast. It has its own visible status area.
- Messages never contain stack traces or internal ids other than the request id.

## 7. The four states

Every screen and every panel that loads data must build all four:

| State | Component | Rule |
|---|---|---|
| Loading | `TableSkeleton`, `FormSkeleton`, `PageHeaderSkeleton`, `PreviewSkeleton` (a game frame) inside a `LoadingRegion` (`components/feedback/skeletons.tsx`) | Same shape as the real content, so nothing jumps. A line of text is only for a step of work the admin waits for ("Getting a private address…"), not for loading |
| Success | The real content | — |
| Empty | `EmptyState` (`@zappyo/ui`) | Says what this is, why it is empty, and offers the next action if the user is allowed |
| Error | `LoadErrorState` (`components/feedback`, over `ErrorState` of `@zappyo/ui`) | Plain message, Retry button, request id |

## 8. Other rules

- **Routes are never typed as strings.** Use `routes.game(gameId)` or `routes.gameTab(gameId, 'builds')` from
  `lib/routes.ts`.
- **Status values are never typed as strings in JSX.** Use `<StatusBadge kind="game" value={game.status} />`.
- **Dates** are shown in the admin's local time with the shared date formatter. The API always sends UTC.
- **Polling** (build status) uses the query hook's refetch interval and stops at a final status
  (`READY`, `FAILED`, `REJECTED`). No hand-written timers. The one exception is a wait that is a step of an
  async flow the admin started and can cancel: the image upload widget waits for its processed asset with
  `waitUntilProcessed` (`components/upload/image-upload.api.ts`), which pauses with the abortable `waitFor`
  of `@zappyo/upload-client` and stops at a final status, on cancel or after a time limit.
- **Heavy parts are loaded on demand:** TipTap and Recharts are imported lazily on the screens that need
  them (`RichTextField` loads the editor with `next/dynamic`; never import `rich-text-editor.tsx` directly). (Uploads use our own small client, not Uppy: [AD-0009](./decisions/AD-0009-our-own-upload-client-instead-of-uppy.md).)
- **A function a server page calls is never exported from a `'use client'` file**: it arrives as a client
  reference and the page fails at run time (the typecheck does not see it). Put it in a plain file next to
  the hook (`components/inbox-counts/counted-lists.ts`, P6-AD-08), as the website does.
- **No third-party scripts** are ever added to the admin app. See [security.md](./security.md).
- **Submitted or uploaded text** is rendered as plain text unless it passed the sanitiser. Never use
  `dangerouslySetInnerHTML` outside the one sanitised rich-text viewer (the theme and sidebar scripts are the
  only other files allowed, fixed strings with no outside input; [security.md](./security.md) section 7).

## 9. A short readable example

One save hook, simplified (the real one is `useUpdateCategory` in `features/categories/api/categories.queries.ts`;
the "Category saved" toast comes from the form's `savedMessage`, not the hook).

```ts
/** Saves an existing category. Refreshes the list and the detail on success. */
export function useUpdateCategory(categoryId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateCategoryInput) => updateCategory(categoryId, input),
    onSuccess: async (saved) => {
      queryClient.setQueryData(categoryKeys.detail(saved.id), saved);
      await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
    },
    // Errors are handled by the form: field errors, stale-update dialog or error banner.
  });
}
```

## 10. Checklist for a new admin screen

- [ ] Listed in [screens.md](./screens.md) with route, permission and phase.
- [ ] Page file is thin and calls `requirePermission`.
- [ ] List uses `DataTable` with URL state; form uses the shared form pattern.
- [ ] Destructive actions use `ConfirmDialog`.
- [ ] Loading, success, empty and error states exist.
- [ ] Buttons and sidebar item are gated by permission.
- [ ] Works with the keyboard; focus is visible; labels exist.
- [ ] Tests from the plan step are written and pass.
