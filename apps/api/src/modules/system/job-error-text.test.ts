import { SYSTEM_JOB_ERROR_MAX_LENGTH } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { safeJobErrorText } from './job-error-text.js';

describe('safeJobErrorText (P7-BE-08)', () => {
  it('removes email addresses and links, tokens and all', () => {
    expect(
      safeJobErrorText(
        'SMTP refused Jane.Doe+games@mail.example.co.uk for https://admin.zappyo.test/invite/abc123?token=x',
      ),
    ).toBe('SMTP refused [address removed] for [link removed]');
  });

  it('keeps an ordinary message as it is', () => {
    expect(safeJobErrorText('Timed out after 120000 ms')).toBe('Timed out after 120000 ms');
  });

  it('gives null for no message', () => {
    expect(safeJobErrorText(null)).toBeNull();
    expect(safeJobErrorText('   ')).toBeNull();
  });

  it('cuts a long message to the length a job row allows', () => {
    const text = safeJobErrorText('x'.repeat(SYSTEM_JOB_ERROR_MAX_LENGTH + 50));
    expect(text).toHaveLength(SYSTEM_JOB_ERROR_MAX_LENGTH);
    expect(text?.endsWith('…')).toBe(true);
  });
});
