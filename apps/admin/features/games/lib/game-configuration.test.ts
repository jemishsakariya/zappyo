import { DEFAULT_RUNTIME_CONFIG, type RuntimeConfig } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  externalFailureText,
  HostLinesSchema,
  linesOf,
  ParameterLinesSchema,
  PlayerSettingsFormSchema,
  playerSettingsBody,
  playerSettingsOf,
} from './game-configuration';

const CONFIG: RuntimeConfig = {
  ...DEFAULT_RUNTIME_CONFIG,
  iframePermissions: ['MICROPHONE'],
  sandboxFlags: ['allow-popups'],
  networkAllowlist: ['api.example.com', 'scores.example.com'],
  extraHeaders: {
    imageSources: ['img.example.com'],
    mediaSources: ['media.example.com'],
    fontSources: ['fonts.example.com'],
  },
  runtimeParameters: { level: '1', mode: 'a=b' },
  sdkCapabilities: ['PROGRESS'],
  minMemoryMb: 512,
  updatedAt: '2026-12-10T10:00:00.000Z',
};

function messagesOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues.map((issue) => issue.message) ?? [];
}

describe('linesOf', () => {
  it('keeps the lines that hold something, trimmed', () => {
    expect(linesOf('  a.com \n\n b.com\n   \n')).toEqual(['a.com', 'b.com']);
    expect(linesOf('')).toEqual([]);
  });
});

describe('HostLinesSchema', () => {
  it('gives the host names, lowercased', () => {
    expect(HostLinesSchema.parse('API.Example.com\n cdn.example.com ')).toEqual([
      'api.example.com',
      'cdn.example.com',
    ]);
    expect(HostLinesSchema.parse('\n')).toEqual([]);
  });

  it('names the line that is wrong, or there twice', () => {
    expect(messagesOf(HostLinesSchema.safeParse('a.example.com\nhttps://b.example.com'))).toEqual([
      'Line 2: use a host name such as cdn.example.com, without https:// or a path.',
    ]);
    expect(messagesOf(HostLinesSchema.safeParse('a.example.com\nA.example.com'))).toEqual([
      'Line 2: a.example.com is there twice.',
    ]);
  });

  it('takes at most 20 host names', () => {
    const hosts = (count: number) =>
      Array.from({ length: count }, (_, index) => `h${String(index)}.example.com`).join('\n');
    expect(HostLinesSchema.safeParse(hosts(20)).success).toBe(true);
    expect(messagesOf(HostLinesSchema.safeParse(hosts(21)))).toEqual([
      'Use at most 20 host names.',
    ]);
  });
});

describe('ParameterLinesSchema', () => {
  it('gives name and value pairs; a value may be empty or hold "="', () => {
    expect(ParameterLinesSchema.parse('level = 1\nmode=a=b\n\ndebug=')).toEqual({
      level: '1',
      mode: 'a=b',
      debug: '',
    });
  });

  it('names the line that is wrong', () => {
    const shape = 'write name=value, the name in letters, digits, ".", "_" or "-".';
    expect(messagesOf(ParameterLinesSchema.safeParse('level=1\nlevel'))).toEqual([
      `Line 2: ${shape}`,
    ]);
    expect(messagesOf(ParameterLinesSchema.safeParse('bad name=1'))).toEqual([`Line 1: ${shape}`]);
    expect(messagesOf(ParameterLinesSchema.safeParse('a=1\na=2'))).toEqual([
      'Line 2: a is there twice.',
    ]);
    expect(messagesOf(ParameterLinesSchema.safeParse(`a=${'x'.repeat(201)}`))).toEqual([
      'Line 1: use at most 200 characters for the value.',
    ]);
    expect(ParameterLinesSchema.safeParse(`a=${'x'.repeat(200)}`).success).toBe(true);
  });

  it('takes at most 20 parameters', () => {
    const lines = (count: number) =>
      Array.from({ length: count }, (_, index) => `p${String(index)}=1`).join('\n');
    expect(ParameterLinesSchema.safeParse(lines(20)).success).toBe(true);
    expect(messagesOf(ParameterLinesSchema.safeParse(lines(21)))).toEqual([
      'Use at most 20 parameters.',
    ]);
    // Past the limit the lines themselves are not checked: the limit is the one message.
    expect(
      messagesOf(
        ParameterLinesSchema.safeParse(`${lines(20)}
bad name`),
      ),
    ).toEqual(['Use at most 20 parameters.']);
  });
});

describe('the player settings form', () => {
  it('shows the configuration as values and sends it back unchanged', () => {
    const values = playerSettingsOf(CONFIG);
    expect(values).toMatchObject({
      networkAllowlist: 'api.example.com\nscores.example.com',
      imageSources: 'img.example.com',
      mediaSources: 'media.example.com',
      fontSources: 'fonts.example.com',
      runtimeParameters: 'level=1\nmode=a=b',
    });
    const { updatedAt, ...config } = CONFIG;
    expect(playerSettingsBody(PlayerSettingsFormSchema.parse(values), updatedAt)).toEqual({
      ...config,
      updatedAt,
    });
    // The defaults are saved from no version at all.
    expect(
      playerSettingsBody(
        PlayerSettingsFormSchema.parse(
          playerSettingsOf({ ...DEFAULT_RUNTIME_CONFIG, updatedAt: null }),
        ),
        null,
      ).updatedAt,
    ).toBeNull();
  });

  it('refuses a wrong aspect ratio and a loading time out of range', () => {
    const values = playerSettingsOf(CONFIG);
    for (const aspectRatio of ['16/9', '0:9', '16:', 'wide', '100:1']) {
      expect(
        messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, aspectRatio })),
        aspectRatio,
      ).toEqual(['Use width:height, for example 16:9.']);
    }
    expect(PlayerSettingsFormSchema.parse({ ...values, aspectRatio: ' 9:16 ' }).aspectRatio).toBe(
      '9:16',
    );
    expect(
      messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, loadingTimeoutSeconds: 4 })),
    ).toEqual(['Use at least 5 seconds.']);
    expect(
      messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, loadingTimeoutSeconds: 601 })),
    ).toEqual(['Use at most 600 seconds.']);
    expect(
      messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, loadingTimeoutSeconds: null })),
    ).toEqual(['Enter a number of seconds.']);
    expect(PlayerSettingsFormSchema.safeParse({ ...values, minMemoryMb: null }).success).toBe(true);
    expect(messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, minMemoryMb: 0 }))).toEqual([
      'Use at least 1 MB, or leave it empty.',
    ]);
    expect(PlayerSettingsFormSchema.safeParse({ ...values, minMemoryMb: 16_384 }).success).toBe(
      true,
    );
    expect(
      messagesOf(PlayerSettingsFormSchema.safeParse({ ...values, minMemoryMb: 16_385 })),
    ).toEqual(['Use at most 16,384 MB.']);
  });
});

describe('externalFailureText', () => {
  it('gives the API reason for a bad status, the fixed line for the rest', () => {
    expect(externalFailureText('BAD_STATUS', 'The page answered 404 instead of 200.')).toBe(
      'The page answered 404 instead of 200.',
    );
    expect(externalFailureText('BAD_STATUS', null)).toBe(
      'The page did not answer as a game page should.',
    );
    expect(externalFailureText('NOT_HTTPS', 'ignored')).toBe(
      'The address must start with https://.',
    );
  });
});
