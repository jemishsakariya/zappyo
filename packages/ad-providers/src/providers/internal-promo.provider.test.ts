import { describe, expect, it } from 'vitest';

import { campaign, freshPage, NOW, slotRequest } from '../ad.test-helpers.js';
import { NO_CONSENT } from '../consent.js';
import type { DisplaySlotRequest } from '../types.js';
import { createInternalPromoProvider, EXTERNAL_PROMO_REL } from './internal-promo.provider.js';

/** Fills a fresh box and lets its image load (or fail). */
async function fill(slot: DisplaySlotRequest, imageEvent: 'load' | 'error' = 'load') {
  const provider = createInternalPromoProvider();
  const { box } = freshPage();
  const filling = provider.fillDisplay(box, slot);
  box.querySelector('img')?.dispatchEvent(new Event(imageEvent));
  return { result: await filling, box, provider };
}

describe('the internal promo provider', () => {
  it('draws the running campaign as an image link sized to the box', async () => {
    const { result, box } = await fill(slotRequest({ campaigns: [campaign()] }));
    expect(result).toEqual({ outcome: 'filled' });
    const link = box.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/category/puzzle');
    expect(link?.getAttribute('target')).toBeNull();
    expect(link?.getAttribute('rel')).toBeNull();
    expect(link?.getAttribute('data-internal-promo')).toBe('promo');
    const image = box.querySelector('img');
    expect(image?.getAttribute('src')).toBe('https://media.zappyo.test/promo.webp');
    expect(image?.getAttribute('alt')).toBe('Play the new puzzle games');
    expect(image?.getAttribute('width')).toBe('728');
    expect(image?.getAttribute('height')).toBe('90');
    expect(image?.style.objectFit).toBe('contain');
    expect(box.querySelector('script')).toBeNull();
  });

  it('opens a sponsor’s https link in a new tab with safe rel values', async () => {
    const sponsor = campaign({ kind: 'SPONSOR', targetUrl: 'https://sponsor.example/offer' });
    const { box } = await fill(slotRequest({ campaigns: [sponsor] }));
    const link = box.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://sponsor.example/offer');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe(EXTERNAL_PROMO_REL);
    expect(EXTERNAL_PROMO_REL).toBe('sponsored noopener noreferrer');
    expect(link?.getAttribute('data-internal-promo')).toBe('sponsor');
  });

  it('shows the running campaign of highest priority', async () => {
    const { box } = await fill(
      slotRequest({
        campaigns: [campaign({ id: 'low' }), campaign({ id: 'high', priority: 3 })],
      }),
    );
    expect(box.querySelector('a')?.dataset.campaignId).toBe('high');
  });

  it('is unfilled outside the campaign dates', async () => {
    const ended = campaign({ endsAt: NOW.toISOString() });
    const future = campaign({ startsAt: '2027-01-01T00:00:00.000Z' });
    for (const outside of [ended, future]) {
      const { result, box } = await fill(slotRequest({ campaigns: [outside] }));
      expect(result).toEqual({ outcome: 'unfilled', detail: 'no-campaign' });
      expect(box.childElementCount).toBe(0);
    }
  });

  it('is unfilled when the image is missing, not https, or fails to load', async () => {
    for (const imageUrl of ['', 'http://media.zappyo.test/promo.webp', 'not a url']) {
      const { result } = await fill(slotRequest({ campaigns: [campaign({ imageUrl })] }));
      expect(result).toEqual({ outcome: 'unfilled', detail: 'no-image' });
    }
    const { result, box } = await fill(slotRequest({ campaigns: [campaign()] }), 'error');
    expect(result).toEqual({ outcome: 'unfilled', detail: 'image-failed' });
    expect(box.childElementCount).toBe(0);
  });

  it('uses a plain http image only from the site’s own media origin', async () => {
    const local = campaign({ imageUrl: 'http://localhost:8080/media/promo.webp' });
    const provider = createInternalPromoProvider({ mediaOrigins: ['http://localhost:8080'] });
    const { box } = freshPage();
    const filling = provider.fillDisplay(box, slotRequest({ campaigns: [local] }));
    box.querySelector('img')?.dispatchEvent(new Event('load'));
    await expect(filling).resolves.toEqual({ outcome: 'filled' });

    const other = campaign({ imageUrl: 'http://elsewhere.example/promo.webp' });
    await expect(
      provider.fillDisplay(freshPage().box, slotRequest({ campaigns: [other] })),
    ).resolves.toEqual({ outcome: 'unfilled', detail: 'no-image' });
  });

  it('is unfilled for a link that is neither https nor a path on the site', async () => {
    const { result } = await fill(
      slotRequest({ campaigns: [campaign({ targetUrl: 'javascript:alert(1)' })] }),
    );
    expect(result).toEqual({ outcome: 'unfilled', detail: 'unsafe-link' });
  });

  it('shows without consent: it loads nothing and tracks nothing', async () => {
    const { result } = await fill(slotRequest({ campaigns: [campaign()], consent: NO_CONSENT }));
    expect(result).toEqual({ outcome: 'filled' });
  });

  it('clears only what it drew', async () => {
    const { box, provider } = await fill(slotRequest({ campaigns: [campaign()] }));
    box.append(box.ownerDocument.createElement('p'));
    provider.clear(box);
    expect([...box.children].map((child) => child.tagName)).toEqual(['P']);
  });

  it('loads with an empty configuration and rejects any other', async () => {
    const provider = createInternalPromoProvider();
    await expect(provider.load({}, NO_CONSENT)).resolves.toEqual({ outcome: 'loaded' });
    await expect(provider.load(undefined, NO_CONSENT)).resolves.toEqual({ outcome: 'loaded' });
    await expect(provider.load({ script: 'x' }, NO_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'invalid-config',
    });
  });
});
