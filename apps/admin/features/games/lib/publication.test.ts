import type { GameStatus, PermissionKey } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { summaryOf } from '@/components/pickers/media-picker';
import { sampleAdminGame } from '@/test/game-samples';
import { sampleMedia } from '@/test/media-samples';

import {
  actionConfirm,
  checklistLines,
  goLiveBlockedReason,
  needsReadyGame,
  offeredActions,
  permissionOf,
  recommendedHints,
  statusLine,
  type StatusAction,
} from './publication';

const EVERYONE = (): boolean => true;

describe('the publish checklist lines', () => {
  it('has the seven required lines, met when none of their keys is missing', () => {
    const lines = checklistLines([], 'ZIP_UPLOAD');
    expect(lines.map((line) => line.label)).toEqual([
      'Title and slug',
      'Short description and long description',
      'At least one category, with one marked primary',
      'Licensing information and the distribution rights confirmation',
      'Icon and thumbnail',
      'A ready active build',
      'Supported devices and orientation saved',
    ]);
    expect(lines.every((line) => line.isMet && !line.wasRefused)).toBe(true);
    expect(lines.map((line) => line.tab)).toEqual([
      'basic',
      'basic',
      'basic',
      'basic',
      'media',
      'builds',
      'configuration',
    ]);
  });

  it('marks a line missing when one of its keys is, and the lines a refusal named', () => {
    const lines = checklistLines(['thumbnail', 'orientation'], 'ZIP_UPLOAD', ['thumbnail']);
    const missing = lines.filter((line) => !line.isMet);
    expect(missing.map((line) => line.label)).toEqual([
      'Icon and thumbnail',
      'Supported devices and orientation saved',
    ]);
    expect(lines.filter((line) => line.wasRefused).map((line) => line.label)).toEqual([
      'Icon and thumbnail',
    ]);
  });

  it('asks an external game for a checked address on the Game configuration tab', () => {
    const line = checklistLines(['activeBuild'], 'EXTERNAL_URL')[5];
    expect(line).toEqual({
      label: 'A game address that passed the check',
      isMet: false,
      tab: 'configuration',
      wasRefused: false,
    });
  });
});

describe('the recommended hints', () => {
  it('are met by how to play with text, a control and a screenshot', () => {
    const empty = sampleAdminGame({ howToPlayHtml: '<p> </p>', controls: [], media: [] });
    expect(recommendedHints(empty).map((hint) => [hint.label, hint.isMet, hint.tab])).toEqual([
      ['How to play', false, 'content'],
      ['Controls', false, 'content'],
      ['At least one screenshot', false, 'media'],
    ]);

    const full = sampleAdminGame({
      howToPlayHtml: '<p>Jump over the cars.</p>',
      controls: [{ key: 'Space', action: 'Jump' }],
      media: [{ role: 'SCREENSHOT', sortOrder: 0, asset: summaryOf(sampleMedia()) }],
    });
    expect(recommendedHints(full).every((hint) => hint.isMet)).toBe(true);
  });

  it('add a meta title and description of its own when the SEO fields could be read (P4-AD-02)', () => {
    const game = sampleAdminGame();
    const lines = recommendedHints(game, { metaTitle: 'Race now', metaDescription: null });
    expect(lines.slice(3).map((hint) => [hint.label, hint.isMet, hint.tab])).toEqual([
      ['A meta title', true, 'seo'],
      ['A meta description', false, 'seo'],
    ]);
    expect(recommendedHints(game)).toHaveLength(3);
  });

  it('does not count another image as a screenshot', () => {
    const game = sampleAdminGame({
      media: [{ role: 'ICON', sortOrder: 0, asset: summaryOf(sampleMedia()) }],
    });
    expect(recommendedHints(game)[2]?.isMet).toBe(false);
  });
});

describe('the status actions offered', () => {
  const cases: [GameStatus, StatusAction[]][] = [
    ['DRAFT', ['publish', 'schedule', 'submit-for-review', 'archive', 'disable']],
    ['IN_REVIEW', ['publish', 'schedule', 'archive', 'disable']],
    ['SCHEDULED', ['publish', 'schedule', 'cancel-schedule', 'archive', 'disable']],
    ['PUBLISHED', ['unpublish', 'archive', 'disable']],
    ['HIDDEN', ['publish', 'schedule', 'archive', 'disable']],
    ['ARCHIVED', ['publish', 'schedule', 'disable']],
  ];
  it.each(cases)('from %s: %j', (status, expected) => {
    expect(offeredActions({ status, isDisabled: false, deletedAt: null }, EVERYONE)).toEqual(
      expected,
    );
  });

  it('offers Enable instead of Disable to a disabled game', () => {
    expect(
      offeredActions({ status: 'PUBLISHED', isDisabled: true, deletedAt: null }, EVERYONE),
    ).toEqual(['unpublish', 'archive', 'enable']);
  });

  it('offers nothing for a game in the bin', () => {
    expect(
      offeredActions(
        { status: 'DRAFT', isDisabled: false, deletedAt: '2026-12-11T10:00:00.000Z' },
        EVERYONE,
      ),
    ).toEqual([]);
  });

  it('offers only Send for review with Edit games alone, and the rest with Publish games', () => {
    const game = { status: 'DRAFT' as const, isDisabled: false, deletedAt: null };
    const only =
      (allowed: PermissionKey) =>
      (permission: PermissionKey): boolean =>
        permission === allowed;
    expect(offeredActions(game, only('games.edit'))).toEqual(['submit-for-review']);
    expect(offeredActions(game, only('games.publish'))).toEqual([
      'publish',
      'schedule',
      'archive',
      'disable',
    ]);
    expect(permissionOf('submit-for-review')).toBe('games.edit');
    expect(permissionOf('enable')).toBe('games.publish');
  });
});

describe('going live', () => {
  it('needs a ready game for Publish and Schedule only', () => {
    expect(needsReadyGame('publish')).toBe(true);
    expect(needsReadyGame('schedule')).toBe(true);
    expect(needsReadyGame('archive')).toBe(false);
    expect(needsReadyGame('cancel-schedule')).toBe(false);
  });

  it('says why it is blocked: the disable switch first, then the checklist', () => {
    expect(goLiveBlockedReason(true, false)).toBeNull();
    expect(goLiveBlockedReason(false, false)).toBe(
      'Complete every required line of the checklist first.',
    );
    expect(goLiveBlockedReason(false, true)).toBe(
      'This game is disabled. Enable it before publishing it.',
    );
  });
});

describe('the confirm texts', () => {
  it('names the game and says what happens', () => {
    expect(actionConfirm('publish', 'Car Racing')).toEqual({
      title: "Publish 'Car Racing'?",
      description: 'It will be visible to everyone.',
      confirmLabel: 'Publish game',
      tone: 'default',
    });
    expect(actionConfirm('unpublish', 'Car Racing').title).toBe("Hide 'Car Racing'?");
    expect(actionConfirm('unpublish', 'Car Racing').confirmLabel).toBe('Hide game');
    expect(actionConfirm('unpublish', 'Car Racing').description).toContain(
      'It will disappear from the website right away.',
    );
    expect(actionConfirm('archive', 'Car Racing')).toMatchObject({
      title: "Archive 'Car Racing'?",
      confirmLabel: 'Archive game',
      tone: 'danger',
    });
    expect(actionConfirm('cancel-schedule', 'Car Racing').confirmLabel).toBe('Cancel schedule');
    expect(actionConfirm('submit-for-review', 'Car Racing').title).toBe(
      "Send 'Car Racing' for review?",
    );
  });
});

describe('the status line', () => {
  it('says where the game stands, with the times', () => {
    expect(statusLine({ status: 'DRAFT', publishedAt: null, scheduledPublishAt: null })).toBe(
      'Draft: only admins can see it.',
    );
    expect(
      statusLine({
        status: 'SCHEDULED',
        publishedAt: null,
        scheduledPublishAt: '2030-01-02T10:00:00.000Z',
      }),
    ).toMatch(/^Scheduled: it will be published on 2 January 2030 at \d\d:\d\d /);
    expect(
      statusLine({
        status: 'PUBLISHED',
        publishedAt: '2026-12-01T10:00:00.000Z',
        scheduledPublishAt: null,
      }),
    ).toMatch(/^Published: visible to everyone\. First published on 1 December 2026/);
    expect(statusLine({ status: 'HIDDEN', publishedAt: null, scheduledPublishAt: null })).toContain(
      'can be published again',
    );
    expect(
      statusLine({ status: 'ARCHIVED', publishedAt: null, scheduledPublishAt: null }),
    ).toContain('Archived');
    expect(
      statusLine({ status: 'IN_REVIEW', publishedAt: null, scheduledPublishAt: null }),
    ).toContain('In review');
  });
});
