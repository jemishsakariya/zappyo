import { describe, expect, it } from 'vitest';

import { captureLogger } from '#test/helpers/test-worker.js';

import { createLogTransport, senderAddress } from './transport.js';

describe('the log transport', () => {
  it('writes the subject and text (with the link) but not the address', async () => {
    const captured = captureLogger();
    await createLogTransport(captured.logger).send({
      to: 'someone@example.com',
      subject: 'Reset your Zappyo admin password',
      text: 'Choose a new password: https://admin.zappyo.test/reset-password?token=xyz',
      html: '<p>…</p>',
    });
    const logged = JSON.stringify(captured.lines);
    expect(logged).toContain('token=xyz');
    expect(logged).not.toContain('someone@example.com');
  });
});

describe('senderAddress', () => {
  it('takes the address out of EMAIL_FROM, with or without a name', () => {
    expect(senderAddress('Zappyo <no-reply@zappyo.local>')).toBe('no-reply@zappyo.local');
    expect(senderAddress('no-reply@zappyo.local')).toBe('no-reply@zappyo.local');
  });
});
