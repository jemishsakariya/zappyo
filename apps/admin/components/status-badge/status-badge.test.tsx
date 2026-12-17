import { render, screen } from '@testing-library/react';
import {
  AD_CAMPAIGN_STATUSES,
  AD_CONNECTION_STATUSES,
  AdminUserStatusSchema,
  BUILD_STATUSES,
  CONTENT_STATUSES,
  GAME_STATUSES,
  INBOX_PRIORITIES,
  INBOX_STATUSES,
  MEDIA_STATUSES,
  SUBMISSION_PREVIEW_STATUSES,
  SUBMISSION_SCAN_STATUSES,
  SUBMISSION_SCAN_SUMMARIES,
  SUBMISSION_STATUSES,
  SYSTEM_JOB_STATES,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { ActiveTag, StatusBadge } from './status-badge';
import { STATUS_LOOKS, statusLook, type StatusKind } from './status-map';

/** Every status value `@zappyo/validation` exports, by kind. */
const ALL_VALUES: Array<[StatusKind, readonly string[]]> = [
  ['game', GAME_STATUSES],
  ['build', BUILD_STATUSES],
  ['submission', SUBMISSION_STATUSES],
  ['scan', [...new Set([...SUBMISSION_SCAN_STATUSES, ...SUBMISSION_SCAN_SUMMARIES])]],
  ['preview', SUBMISSION_PREVIEW_STATUSES],
  ['inbox', INBOX_STATUSES],
  ['priority', INBOX_PRIORITIES],
  ['content', CONTENT_STATUSES],
  ['adminUser', AdminUserStatusSchema.options],
  ['media', MEDIA_STATUSES],
  ['campaign', AD_CAMPAIGN_STATUSES],
  ['adConnection', AD_CONNECTION_STATUSES],
  ['job', SYSTEM_JOB_STATES],
];

describe('the status mapping', () => {
  it.each(ALL_VALUES)(
    'covers every %s status from @zappyo/validation and nothing else',
    (kind, values) => {
      expect(Object.keys(STATUS_LOOKS[kind]).sort()).toEqual([...values].sort());
    },
  );

  it('gives every value a sentence-case label', () => {
    for (const looks of Object.values(STATUS_LOOKS)) {
      for (const look of Object.values(looks)) {
        expect(look.label).toMatch(/^[A-Z][a-z ]+$/);
      }
    }
  });

  it('matches the table in ui-ux.md for a few values', () => {
    expect(statusLook('submission', 'PENDING_REVIEW')).toEqual({
      label: 'Needs review',
      tone: 'warning',
    });
    expect(statusLook('build', 'REJECTED')).toEqual({
      label: 'Rejected',
      tone: 'danger',
      solid: true,
    });
    expect(statusLook('build', 'PROCESSING')).toMatchObject({ tone: 'info', busy: true });
    expect(statusLook('submission', 'AWAITING_FILES')).toEqual({
      label: 'Awaiting files',
      tone: 'neutral',
    });
    expect(statusLook('submission', 'EXPIRED')).toEqual({ label: 'Expired', tone: 'muted' });
    expect(statusLook('inbox', 'NEW')).toEqual({ label: 'New', tone: 'warning' });
    expect(statusLook('inbox', 'IN_PROGRESS')).toEqual({ label: 'In progress', tone: 'info' });
    expect(statusLook('priority', 'HIGH')).toEqual({ label: 'High', tone: 'danger' });
    expect(statusLook('scan', 'UNSAFE')).toEqual({ label: 'Unsafe', tone: 'danger', solid: true });
    expect(statusLook('scan', 'CLEAN')).toEqual({ label: 'Clean', tone: 'success' });
    expect(statusLook('emailVerification', 'UNVERIFIED')).toEqual({
      label: 'Not verified',
      tone: 'warning',
    });
    expect(statusLook('queue', 'PAUSED')).toEqual({ label: 'Paused', tone: 'warning' });
  });

  it('falls back to neutral with the raw value for an unknown status', () => {
    expect(statusLook('game', 'ON_FIRE')).toEqual({ label: 'ON_FIRE', tone: 'neutral' });
    expect(statusLook('game', 'toString')).toEqual({ label: 'toString', tone: 'neutral' });
  });
});

describe('StatusBadge', () => {
  it('shows text plus a tone, never colour alone', () => {
    render(<StatusBadge kind="game" status="IN_REVIEW" />);
    const badge = screen.getByText('In review');
    expect(badge.dataset.tone).toBe('info');
    expect(badge.classList.contains('text-info')).toBe(true);
  });

  it('adds a spinner for running work and fills the strongest states', () => {
    const { container } = render(
      <>
        <StatusBadge kind="build" status="UPLOADING" />
        <StatusBadge kind="build" status="REJECTED" />
      </>,
    );
    expect(
      container.querySelector('.motion-safe\\:animate-spin')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(screen.getByText('Rejected').classList.contains('bg-danger')).toBe(true);
  });

  it('shows an unknown value as itself', () => {
    render(<StatusBadge kind="content" status="LOST_IN_SPACE" />);
    expect(screen.getByText('LOST_IN_SPACE').dataset.tone).toBe('neutral');
  });

  it('has a separate Active tag for the live build', () => {
    render(<ActiveTag />);
    expect(screen.getByText('Active').classList.contains('bg-acc-fill')).toBe(true);
  });
});
