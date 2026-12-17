import { createServer, type Server, type Socket } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';

import { captureLogger } from '#test/helpers/test-worker.js';

import { createLogTransport, createSmtpTransport, senderAddress } from './transport.js';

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

describe('the SMTP transport’s timeouts (P8-BE-07)', () => {
  let server: Server | undefined;
  const sockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of sockets.splice(0)) {
      socket.destroy();
    }
    const running = server;
    server = undefined;
    await new Promise<void>((resolve) => {
      if (running === undefined) {
        resolve();
        return;
      }
      running.close(() => {
        resolve();
      });
    });
  });

  /** A mail server that takes the connection and never says anything. */
  async function silentMailServer(): Promise<number> {
    const started = createServer((socket) => {
      sockets.push(socket);
    });
    server = started;
    await new Promise<void>((resolve) => {
      started.listen(0, '127.0.0.1', resolve);
    });
    const address = started.address();
    return typeof address === 'object' && address !== null ? address.port : 0;
  }

  it('gives up when the server never greets, and the job may retry', async () => {
    const port = await silentMailServer();
    const transport = createSmtpTransport(
      { host: '127.0.0.1', port, secure: false, user: undefined, password: undefined },
      'Zappyo <hello@zappyo.test>',
      { connectionTimeoutMs: 200, greetingTimeoutMs: 200, socketTimeoutMs: 200 },
    );
    const startedAt = Date.now();

    const failure = await transport
      .send({ to: 'someone@example.com', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' })
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(failure).toBeInstanceOf(Error);
    // A plain error, not UnrecoverableError: BullMQ tries the job again later.
    expect(failure).not.toHaveProperty('name', 'UnrecoverableError');
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });
});
