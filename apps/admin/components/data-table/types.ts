import type { ReactNode } from 'react';

/*
 * What a feature gives the DataTable (kyp/adminpanel/conventions.md section 2). Columns live in
 * `<feature>.columns.tsx`.
 */

export type DataTableColumn<Row> = {
  /** Unique within the table. */
  id: string;
  /** The header text. Also the label of the value in the phone card. */
  header: string;
  /** What the cell shows. */
  cell: (row: Row) => ReactNode;
  /**
   * Makes the column sortable by this API sort field (`name` sorts by `name` and `-name`). `firstSort`
   * says which way the first click sorts: names A→Z, dates newest first.
   */
  sortField?: string;
  firstSort?: 'asc' | 'desc';
  /** Numbers are right-aligned with tabular digits. */
  align?: 'start' | 'end';
  /**
   * Hidden below this width, so the less important columns go first: `lg` and `xl` are screen widths, and
   * `table-<px>` is the width of the table itself, for a table with many columns, whose room also depends
   * on the sidebar being open or not.
   */
  hideBelow?:
    | 'lg'
    | 'xl'
    | 'table-864'
    | 'table-992'
    | 'table-1136'
    | 'table-1232'
    | 'table-1344'
    | 'table-1504';
  /**
   * Its place in the phone card: `title` (the first line, usually the link), `status` (next to the
   * title), `field` (a label and value, the default) or `hidden`.
   */
  card?: 'title' | 'status' | 'field' | 'hidden';
  /** Width hint for the desktop table, as a Tailwind class (`w-40`). */
  widthClass?: string;
};

export type ConfirmSpec = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'default' | 'danger';
  typedConfirmation?: string;
  /** Keeps the confirm button off: the action is not allowed now, and the description says why. */
  confirmDisabled?: boolean;
};

/** One item of a row's action menu. */
export type RowAction = {
  label: string;
  /** A link (`Open`), or … */
  href?: string;
  /**
   * Load the link's page in full instead of a client-side route change: for a page with a security
   * policy of its own (a build's preview), as the policy belongs to the loaded document.
   */
  fullPageLoad?: boolean;
  /**
   * … an action. A rejected promise shows its reason in the confirm dialog or as an error toast. It gets
   * the menu button it was chosen from, for a dialog of its own to give focus back to.
   */
  onSelect?: (opener: HTMLElement | null) => Promise<void> | void;
  /** Destructive actions sit at the bottom, after a divider, in the danger colour. */
  destructive?: boolean;
  /** Ask first. Destructive actions should always ask. */
  confirm?: ConfirmSpec;
};

/** One button of the bulk bar, for the selected rows of the current page. */
export type BulkAction<Row> = {
  label: string;
  /**
   * Runs the action on the chosen rows, which are then unselected. An action that asks for a value in a
   * dialog of its own resolves once that dialog closes, with `false` when it was cancelled: the rows stay
   * selected then.
   */
  onAction: (rows: readonly Row[]) => Promise<boolean | void> | boolean | void;
  destructive?: boolean;
  confirm?: (rows: readonly Row[]) => ConfirmSpec;
};

/** One filter of the toolbar: a select over the values its schema allows. */
export type DataTableFilter = {
  /** The query parameter (and schema key). */
  key: string;
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  /**
   * The first option, shown while the URL sets no value: `{label}: all` unless given. A filter whose schema
   * has a default (the inboxes open on `OPEN`) names that default here, and offers "all" as an option.
   */
  unsetLabel?: string;
};
