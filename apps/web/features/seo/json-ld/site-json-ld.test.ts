import { describe, expect, it } from 'vitest';

import { serializeJsonLd } from './serialize-json-ld';
import { organizationJsonLd, webSiteJsonLd, type SiteFacts } from './site-json-ld';
import { isStructuredDataOn } from './structured-data-switches';

const SITE: SiteFacts = {
  siteName: 'Zappyo',
  origin: 'https://zappyo.test',
  logoUrl: 'https://zappyo.test/icon-512.png',
  sameAs: [],
};

describe('serializeJsonLd', () => {
  it('wraps the nodes in one graph and reads back unchanged', () => {
    const nodes = [{ '@type': 'Thing', name: 'Tom & Jerry <3', note: 'a\u2028b' }];
    const text = serializeJsonLd(nodes);
    expect(JSON.parse(text)).toEqual({ '@context': 'https://schema.org', '@graph': nodes });
  });

  it('never lets a title close the script', () => {
    const text = serializeJsonLd([
      { '@type': 'Thing', name: '</script><script>alert(1)</script>' },
    ]);
    expect(text).not.toContain('<');
    expect(text).not.toContain('>');
    expect(text).toContain('\\u003c/script\\u003e');
  });
});

describe('organizationJsonLd and webSiteJsonLd', () => {
  it('names the organization with its logo, and its profiles only when there are some', () => {
    expect(organizationJsonLd(SITE)).toEqual({
      '@type': 'Organization',
      '@id': 'https://zappyo.test/#organization',
      name: 'Zappyo',
      url: 'https://zappyo.test/',
      logo: 'https://zappyo.test/icon-512.png',
    });
    expect(organizationJsonLd({ ...SITE, sameAs: ['https://social.test/zappyo'] }).sameAs).toEqual([
      'https://social.test/zappyo',
    ]);
  });

  it('gives the website a search action that opens the search page', () => {
    expect(webSiteJsonLd(SITE)).toEqual({
      '@type': 'WebSite',
      '@id': 'https://zappyo.test/#website',
      name: 'Zappyo',
      url: 'https://zappyo.test/',
      publisher: { '@id': 'https://zappyo.test/#organization' },
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: 'https://zappyo.test/search?q={search_term_string}',
        },
        'query-input': 'required name=search_term_string',
      },
    });
  });
});

describe('isStructuredDataOn', () => {
  it('keeps every type on unless the item turned it off', () => {
    expect(isStructuredDataOn(null, 'VideoGame')).toBe(true);
    const seo = {
      title: 'T',
      description: 'D',
      canonicalPath: '/games/t',
      isIndexable: true,
      ogTitle: 'T',
      ogDescription: 'D',
      ogImageUrl: null,
      disabledStructuredData: ['FAQPage' as const],
    };
    expect(isStructuredDataOn(seo, 'VideoGame')).toBe(true);
    expect(isStructuredDataOn(seo, 'FAQPage')).toBe(false);
  });
});
