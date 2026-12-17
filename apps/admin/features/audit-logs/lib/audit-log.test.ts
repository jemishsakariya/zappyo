import { AUDIT_ACTIONS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { diffRows, fieldLabel, jsonText } from './audit-diff';
import { AUDIT_ACTION_FILTER, actionLabel, auditListQuery, entityTypeLabel } from './audit-log';

describe('the audit log labels', () => {
  it('names actions and entity types in words', () => {
    expect(actionLabel('games.published')).toBe('Games: published');
    expect(actionLabel('auth.login.failed')).toBe('Auth: login failed');
    expect(actionLabel('game_builds.retried')).toBe('Game builds: retried');
    expect(actionLabel('legacy')).toBe('Legacy');
    expect(entityTypeLabel('game_build')).toBe('Game build');
    expect(entityTypeLabel('something_new')).toBe('Something new');
  });

  it('offers every action of the contract in the filter', () => {
    expect(AUDIT_ACTION_FILTER.options.map((option) => option.value)).toEqual([...AUDIT_ACTIONS]);
  });

  it('sends the dates with the filters', () => {
    expect(
      auditListQuery(
        { page: 2, pageSize: 24, action: 'games.published' },
        { from: '2026-12-01', to: '2026-12-16' },
      ),
    ).toEqual({
      page: 2,
      pageSize: 24,
      action: 'games.published',
      from: '2026-12-01',
      to: '2026-12-16',
    });
  });
});

describe('the before and after rows', () => {
  it('gives one row per field and marks the changed ones', () => {
    expect(
      diffRows(
        { status: 'DRAFT', title: 'Car Racing' },
        { status: 'PUBLISHED', title: 'Car Racing' },
      ),
    ).toEqual([
      {
        field: 'Status',
        kind: 'value',
        before: { kind: 'value', text: 'DRAFT' },
        after: { kind: 'value', text: 'PUBLISHED' },
        changed: true,
      },
      {
        field: 'Title',
        kind: 'value',
        before: { kind: 'value', text: 'Car Racing' },
        after: { kind: 'value', text: 'Car Racing' },
        changed: false,
      },
    ]);
  });

  it('shows a created or deleted entity with an empty side', () => {
    expect(diffRows(null, { isEnabled: true })).toEqual([
      {
        field: 'Is enabled',
        kind: 'value',
        before: { kind: 'missing' },
        after: { kind: 'value', text: 'Yes' },
        changed: true,
      },
    ]);
    expect(diffRows('old', null)[0]).toMatchObject({ field: 'Value', after: { kind: 'missing' } });
    expect(diffRows(null, null)).toEqual([]);
  });

  it('never gives a secret value, only that it changed', () => {
    const rows = diffRows({ apiKey: '[removed]' }, { apiKey: '[removed]' });
    expect(rows).toEqual([{ field: 'Api key', kind: 'secret' }]);
    expect(JSON.stringify(rows)).not.toContain('[removed]');
  });

  it('writes values as plain text', () => {
    expect(jsonText('')).toBe('(empty)');
    expect(jsonText(3)).toBe('3');
    expect(jsonText(false)).toBe('No');
    expect(jsonText(null)).toBe('None');
    expect(jsonText(['a', 'b'])).toBe('[\n  "a",\n  "b"\n]');
    expect(fieldLabel('retry_after_seconds')).toBe('Retry after seconds');
    expect(fieldLabel('retryAfterSeconds')).toBe('Retry after seconds');
  });
});
