import {
  GameControlSchema,
  UpdateGameBodySchema,
  type AdminGame,
  type GameControl,
  type UpdateGameBody,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The Content tab (P2-AD-15): the game page's rich-text sections and the controls list. Every field of the
 * tab is sent on each save, with the version the form loaded.
 */

/** The most control rows a game has (the API's limit). */
export const MAX_CONTROLS = 30;

const KEY_MAX = 40;
const ACTION_MAX = 120;

/** One row of the controls editor. `rowId` only keeps a row's place while it moves; it is never sent. */
export type ControlRow = { rowId: string; key: string; action: string };

let lastRowId = 0;

/** A new row id, unique in this page. */
export function newRowId(): string {
  lastRowId += 1;
  return `control-${String(lastRowId)}`;
}

/** The rows for a saved controls list. */
export function controlRowsOf(controls: readonly GameControl[]): ControlRow[] {
  return controls.map((control) => ({ rowId: newRowId(), ...control }));
}

/** A row with neither a key nor an action: left out of the save. */
export function isEmptyRow(row: Pick<ControlRow, 'key' | 'action'>): boolean {
  return row.key.trim() === '' && row.action.trim() === '';
}

/**
 * The controls rows. An empty row is dropped; a row with only a key or only an action says which part is
 * missing, on that box. The value becomes the list the API takes, trimmed.
 */
export const ControlRowsSchema = z
  .array(z.object({ rowId: z.string(), key: z.string(), action: z.string() }))
  .superRefine((rows, context) => {
    const filled = rows.filter((row) => !isEmptyRow(row));
    if (filled.length > MAX_CONTROLS) {
      context.addIssue({
        code: 'custom',
        message: `Use at most ${String(MAX_CONTROLS)} controls.`,
      });
    }
    rows.forEach((row, index) => {
      if (isEmptyRow(row)) {
        return;
      }
      const key = row.key.trim();
      const action = row.action.trim();
      if (key === '') {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Enter the key, such as Space.',
        });
      } else if (key.length > KEY_MAX) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: `Use at most ${String(KEY_MAX)} characters.`,
        });
      }
      if (action === '') {
        context.addIssue({
          code: 'custom',
          path: [index, 'action'],
          message: 'Say what the key does.',
        });
      } else if (action.length > ACTION_MAX) {
        context.addIssue({
          code: 'custom',
          path: [index, 'action'],
          message: `Use at most ${String(ACTION_MAX)} characters.`,
        });
      }
    });
  })
  .transform((rows) =>
    rows
      .filter((row) => !isEmptyRow(row))
      .map((row) => GameControlSchema.parse({ key: row.key, action: row.action })),
  );

const fields = UpdateGameBodySchema.shape;

export const GameContentFormSchema = z.object({
  howToPlayHtml: fields.howToPlayHtml.unwrap(),
  controls: ControlRowsSchema,
  featuresHtml: fields.featuresHtml.unwrap(),
  tipsHtml: fields.tipsHtml.unwrap(),
  additionalContentHtml: fields.additionalContentHtml.unwrap(),
});

export type GameContentValues = z.input<typeof GameContentFormSchema>;
export type GameContentOutput = z.output<typeof GameContentFormSchema>;

/** The form's values for a game as the API gives it. */
export function contentValuesOf(game: AdminGame): GameContentValues {
  return {
    howToPlayHtml: game.howToPlayHtml,
    controls: controlRowsOf(game.controls),
    featuresHtml: game.featuresHtml,
    tipsHtml: game.tipsHtml,
    additionalContentHtml: game.additionalContentHtml,
  };
}

/** The save body: every field of the tab, with the version the form loaded. */
export function contentBody(values: GameContentOutput, updatedAt: string): UpdateGameBody {
  return {
    howToPlayHtml: values.howToPlayHtml,
    controls: values.controls,
    featuresHtml: values.featuresHtml,
    tipsHtml: values.tipsHtml,
    additionalContentHtml: values.additionalContentHtml,
    updatedAt,
  };
}

const ControlRowsTextSchema = z.array(z.object({ key: z.string(), action: z.string() })).catch([]);

/** The controls for the stale-update dialog: "Space: Jump, Arrows: Move", or "(empty)". */
export function controlsText(value: unknown): string {
  const rows = ControlRowsTextSchema.parse(value).filter((row) => !isEmptyRow(row));
  if (rows.length === 0) {
    return '(empty)';
  }
  return rows.map((row) => `${row.key.trim()}: ${row.action.trim()}`).join(', ');
}
