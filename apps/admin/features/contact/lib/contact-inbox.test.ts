import { describe, expect, it } from 'vitest';

import { ContactInboxQuerySchema, contactListQuery, replyMailto } from './contact-inbox';

describe('the contact inbox query', () => {
  it('asks for the open messages by default and for every status with ALL', () => {
    const byDefault = ContactInboxQuerySchema.parse({});
    expect(contactListQuery(byDefault)).toEqual({
      page: 1,
      pageSize: 24,
      sort: '-createdAt',
      status: 'OPEN',
    });
    expect(contactListQuery({ ...byDefault, status: 'ALL', q: 'mia' })).toEqual({
      page: 1,
      pageSize: 24,
      sort: '-createdAt',
      q: 'mia',
    });
  });
});

describe('replyMailto', () => {
  it('fills in the address and a reply subject, encoded', () => {
    expect(replyMailto('a+b@example.test', 'Ads & you?')).toBe(
      'mailto:a%2Bb@example.test?subject=Re%3A%20Ads%20%26%20you%3F',
    );
    expect(replyMailto('a@example.test', 'RE: Hi')).toBe(
      'mailto:a@example.test?subject=RE%3A%20Hi',
    );
  });
});
