import { describe, expect, it } from 'vitest';

import { LOGIN_LIMIT, realIpProblems } from './real-ip.js';
import { reachedDataStores } from './probes.js';

const LIMITED_AT_THE_END = [...Array.from({ length: LOGIN_LIMIT }, () => 401), 429];

describe('realIpProblems', () => {
  it('accepts a proxy that believes Cloudflare and nobody else', () => {
    expect(
      realIpProblems({
        cloudflareFirst: LIMITED_AT_THE_END,
        cloudflareSecond: [401],
        directSpoofed: LIMITED_AT_THE_END,
        directSpoofedAgain: [429],
      }),
    ).toEqual([]);
  });

  it('notices when every Cloudflare visitor is counted as one', () => {
    const problems = realIpProblems({
      cloudflareFirst: LIMITED_AT_THE_END,
      cloudflareSecond: [429],
      directSpoofed: LIMITED_AT_THE_END,
      directSpoofedAgain: [429],
    });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/second visitor/);
  });

  it('notices when a header from outside Cloudflare is believed', () => {
    const problems = realIpProblems({
      cloudflareFirst: LIMITED_AT_THE_END,
      cloudflareSecond: [401],
      directSpoofed: LIMITED_AT_THE_END,
      directSpoofedAgain: [401],
    });

    expect(problems).toEqual(['From outside Cloudflare, CF-Connecting-IP was believed: 401']);
  });

  it('notices a limit that never comes', () => {
    const neverLimited = Array.from({ length: LOGIN_LIMIT + 1 }, () => 401);

    expect(
      realIpProblems({
        cloudflareFirst: neverLimited,
        cloudflareSecond: [401],
        directSpoofed: LIMITED_AT_THE_END,
        directSpoofedAgain: [429],
      }),
    ).toHaveLength(1);
  });
});

describe('reachedDataStores', () => {
  it('lists only the probes that connected', () => {
    expect(
      reachedDataStores([
        { from: 'web', target: 'postgres:5432', answer: 'closed:ENOTFOUND' },
        { from: 'elsewhere', target: '10.0.0.2:6379', answer: 'open' },
        { from: 'elsewhere', target: '10.0.0.3:3900', answer: '' },
      ]),
    ).toEqual([
      'elsewhere reached 10.0.0.2:6379 (open)',
      'elsewhere reached 10.0.0.3:3900 (no answer)',
    ]);
  });
});
