import { describe, expect, it } from 'vitest';

import { campaign, NOW } from './ad.test-helpers.js';
import { campaignLinkOf, isCampaignRunning, pickRunningCampaign } from './campaigns.js';

describe('isCampaignRunning', () => {
  it('runs from its start until, but not at, its end', () => {
    const running = campaign({ startsAt: NOW.toISOString(), endsAt: '2026-12-16T13:00:00.000Z' });
    expect(isCampaignRunning(running, NOW)).toBe(true);
    expect(isCampaignRunning(running, new Date('2026-12-16T11:59:59.999Z'))).toBe(false);
    expect(isCampaignRunning(running, new Date('2026-12-16T13:00:00.000Z'))).toBe(false);
  });

  it('runs for ever without an end date', () => {
    expect(isCampaignRunning(campaign({ endsAt: null }), new Date('2099-01-01'))).toBe(true);
  });
});

describe('pickRunningCampaign', () => {
  it('picks the running campaign of highest priority', () => {
    const chosen = pickRunningCampaign(
      [
        campaign({ id: 'low', priority: 1 }),
        campaign({ id: 'high', priority: 5 }),
        campaign({ id: 'ended', priority: 9, endsAt: '2026-12-10T00:00:00.000Z' }),
        campaign({ id: 'future', priority: 9, startsAt: '2026-12-20T00:00:00.000Z' }),
      ],
      NOW,
    );
    expect(chosen?.id).toBe('high');
  });

  it('breaks a tie with the newest start, then the id', () => {
    const older = campaign({ id: 'b-older', startsAt: '2026-12-01T00:00:00.000Z' });
    const newer = campaign({ id: 'c-newer', startsAt: '2026-12-10T00:00:00.000Z' });
    const twin = campaign({ id: 'a-twin', startsAt: '2026-12-10T00:00:00.000Z' });
    expect(pickRunningCampaign([older, newer], NOW)?.id).toBe('c-newer');
    expect(pickRunningCampaign([newer, twin], NOW)?.id).toBe('a-twin');
  });

  it('gives null when nothing runs', () => {
    expect(pickRunningCampaign([], NOW)).toBeNull();
    expect(pickRunningCampaign([campaign({ endsAt: NOW.toISOString() })], NOW)).toBeNull();
  });
});

describe('campaignLinkOf', () => {
  it('keeps a path on the site in the same tab', () => {
    expect(campaignLinkOf('/category/puzzle')).toEqual({
      kind: 'internal',
      href: '/category/puzzle',
    });
  });

  it('opens an https address of another site as external', () => {
    expect(campaignLinkOf('https://sponsor.example/offer')).toEqual({
      kind: 'external',
      href: 'https://sponsor.example/offer',
    });
  });

  it('refuses anything else', () => {
    for (const target of [
      '//evil.example/x',
      '/\\evil.example',
      'http://sponsor.example',
      'javascript:alert(1)',
      'data:text/html,hi',
      'category/puzzle',
      '',
    ]) {
      expect(campaignLinkOf(target)).toBeNull();
    }
  });
});
