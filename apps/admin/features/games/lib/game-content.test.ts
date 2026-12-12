import { describe, expect, it } from 'vitest';

import { sampleAdminGame } from '@/test/game-samples';

import {
  contentBody,
  contentValuesOf,
  ControlRowsSchema,
  controlRowsOf,
  controlsText,
  GameContentFormSchema,
  isEmptyRow,
  MAX_CONTROLS,
} from './game-content';

function row(key: string, action: string, rowId = `${key}-${action}`) {
  return { rowId, key, action };
}

function messagesOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues.map((issue) => issue.message) ?? [];
}

function pathsOf(result: { error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join('.')) ?? [];
}

describe('the controls rows', () => {
  it('gives the filled rows, trimmed, in order, leaving empty ones out', () => {
    expect(
      ControlRowsSchema.parse([
        row(' Space ', ' Jump '),
        row('', ''),
        row('  ', '   '),
        row('Arrows', 'Move'),
      ]),
    ).toEqual([
      { key: 'Space', action: 'Jump' },
      { key: 'Arrows', action: 'Move' },
    ]);
    expect(isEmptyRow({ key: ' ', action: '' })).toBe(true);
    expect(isEmptyRow({ key: 'W', action: '' })).toBe(false);
  });

  it('names the missing or too long part of a row, at that row', () => {
    const result = ControlRowsSchema.safeParse([
      row('Space', 'Jump'),
      row('W', ''),
      row('', 'Climb'),
      row('k'.repeat(41), 'a'.repeat(121)),
      row('k'.repeat(40), 'a'.repeat(120)),
    ]);
    expect(messagesOf(result)).toEqual([
      'Say what the key does.',
      'Enter the key, such as Space.',
      'Use at most 40 characters.',
      'Use at most 120 characters.',
    ]);
    expect(pathsOf(result)).toEqual(['1.action', '2.key', '3.key', '3.action']);
  });

  it(`takes at most ${String(MAX_CONTROLS)} filled rows, empty ones not counted`, () => {
    const filled = (count: number) =>
      Array.from({ length: count }, (_, index) => row(`K${String(index)}`, 'Act'));
    expect(ControlRowsSchema.safeParse([...filled(30), row('', '')]).success).toBe(true);
    expect(messagesOf(ControlRowsSchema.safeParse(filled(31)))).toEqual([
      'Use at most 30 controls.',
    ]);
  });

  it('writes the rows for the stale dialog', () => {
    expect(controlsText([row('Space', 'Jump'), row('', ''), row(' W ', ' Climb ')])).toBe(
      'Space: Jump, W: Climb',
    );
    expect(controlsText([row('', '')])).toBe('(empty)');
    expect(controlsText('not a list')).toBe('(empty)');
  });

  it('gives every saved control a row id of its own', () => {
    const rows = controlRowsOf([
      { key: 'Space', action: 'Jump' },
      { key: 'Space', action: 'Jump' },
    ]);
    expect(rows.map((item) => item.key)).toEqual(['Space', 'Space']);
    expect(new Set(rows.map((item) => item.rowId)).size).toBe(2);
  });
});

describe('the Content form', () => {
  it('sends every field of the tab, from the game and back', () => {
    const game = sampleAdminGame({
      howToPlayHtml: '<p>Play</p>',
      featuresHtml: '<p>Features</p>',
      tipsHtml: '<p>Tips</p>',
      additionalContentHtml: '<table><tbody><tr><td>1</td></tr></tbody></table>',
      controls: [{ key: 'Space', action: 'Jump' }],
    });
    const output = GameContentFormSchema.parse(contentValuesOf(game));
    expect(contentBody(output, '2026-12-01T10:00:00.000Z')).toEqual({
      howToPlayHtml: '<p>Play</p>',
      controls: [{ key: 'Space', action: 'Jump' }],
      featuresHtml: '<p>Features</p>',
      tipsHtml: '<p>Tips</p>',
      additionalContentHtml: '<table><tbody><tr><td>1</td></tr></tbody></table>',
      updatedAt: '2026-12-01T10:00:00.000Z',
    });
  });

  it('refuses a section over 50,000 characters', () => {
    const values = contentValuesOf(sampleAdminGame({ tipsHtml: 'x'.repeat(50_001) }));
    expect(messagesOf(GameContentFormSchema.safeParse(values))).toEqual([
      'Use at most 50,000 characters.',
    ]);
  });
});
