import {
  AspectRatioSchema,
  GAME_EXTRA_SANDBOX_FLAGS,
  GAME_ORIENTATIONS,
  GAME_PERMISSIONS,
  GAME_TYPES,
  HostNameSchema,
  LOADING_TIMEOUT_SECONDS,
  PutRuntimeConfigBodySchema,
  RuntimeParametersSchema,
  SDK_CAPABILITIES,
  SUPPORTED_DEVICES,
  type ExternalCheckFailure,
  type GameOrientation,
  type GamePermission,
  type GameSandboxFlag,
  type PutRuntimeConfigBody,
  type RuntimeConfig,
  type SdkCapability,
} from '@zappyo/validation';
import { z } from 'zod';

import type { FieldOption } from '@/components/form';

import { GAME_TYPE_LABELS, SUPPORTED_DEVICE_LABELS } from './game-labels';

/*
 * The Game configuration tab's words and form values (P2-AD-14, kyp/backend/game-pipeline.md section 13).
 * Lists of host names and the runtime parameters are edited as text, one per line.
 */

export const ORIENTATION_LABELS: Record<GameOrientation, string> = {
  ANY: 'Either way',
  LANDSCAPE: 'Landscape',
  PORTRAIT: 'Portrait',
};

export const PERMISSION_LABELS: Record<GamePermission, string> = {
  MOTION_SENSORS: 'Motion sensors (tilt and turn)',
  MICROPHONE: 'Microphone',
  CAMERA: 'Camera',
  CLIPBOARD_WRITE: 'Copy to the clipboard',
};

export const SANDBOX_FLAG_LABELS: Record<GameSandboxFlag, string> = {
  'allow-popups': 'Open links in a new tab',
  'allow-forms': 'Send forms',
};

export const SDK_CAPABILITY_LABELS: Record<SdkCapability, string> = {
  ADS_INTERSTITIAL: 'Ads between levels',
  ADS_REWARDED: 'Ads that give a reward',
  PROGRESS: 'Save progress',
  LIFECYCLE: 'Loading and pause events',
};

function optionsOf<Value extends string>(
  values: readonly Value[],
  labels: Readonly<Record<Value, string>>,
): FieldOption[] {
  return values.map((value) => ({ value, label: labels[value] }));
}

export const ORIENTATION_OPTIONS = optionsOf(GAME_ORIENTATIONS, ORIENTATION_LABELS);
export const PERMISSION_OPTIONS = optionsOf(GAME_PERMISSIONS, PERMISSION_LABELS);
export const SANDBOX_FLAG_OPTIONS = optionsOf(GAME_EXTRA_SANDBOX_FLAGS, SANDBOX_FLAG_LABELS);
export const SDK_CAPABILITY_OPTIONS = optionsOf(SDK_CAPABILITIES, SDK_CAPABILITY_LABELS);
export const DEVICE_OPTIONS = optionsOf(SUPPORTED_DEVICES, SUPPORTED_DEVICE_LABELS);
/** Engines an admin may choose for an uploaded build; an external page is not one. */
export const ENGINE_OPTIONS = optionsOf(
  GAME_TYPES.filter((type) => type !== 'EXTERNAL_IFRAME'),
  GAME_TYPE_LABELS,
);

/** The lines of a text box that hold something, trimmed. */
export function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

const MAX_HOSTS = 20;
const MAX_PARAMETERS = 20;

/**
 * Host names, one per line: each line is checked on its own, so the message says which one is wrong.
 * The value becomes the list the API takes, lowercased.
 */
export const HostLinesSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_HOSTS) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_HOSTS} host names.` });
      return;
    }
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const host = HostNameSchema.safeParse(line);
      if (!host.success) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: use a host name such as cdn.example.com, without https:// or a path.`,
        });
      } else if (seen.has(host.data)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: ${host.data} is there twice.`,
        });
      } else {
        seen.add(host.data);
      }
    });
  })
  .transform((text) => linesOf(text).map((line) => line.toLowerCase()));

const PARAMETER_KEY = /^[A-Za-z0-9_.-]{1,40}$/;

/** Runtime parameters, one `name=value` per line; the value may be empty and may hold `=`. */
export const ParameterLinesSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_PARAMETERS) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_PARAMETERS} parameters.` });
      return;
    }
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const separator = line.indexOf('=');
      const name = separator === -1 ? line : line.slice(0, separator).trim();
      const value = separator === -1 ? '' : line.slice(separator + 1).trim();
      if (separator === -1 || !PARAMETER_KEY.test(name)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: write name=value, the name in letters, digits, ".", "_" or "-".`,
        });
      } else if (value.length > 200) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: use at most 200 characters for the value.`,
        });
      } else if (seen.has(name)) {
        context.addIssue({ code: 'custom', message: `Line ${index + 1}: ${name} is there twice.` });
      } else {
        seen.add(name);
      }
    });
  })
  .transform((text) =>
    Object.fromEntries(
      linesOf(text).map((line) => {
        const separator = line.indexOf('=');
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
    ),
  )
  .pipe(RuntimeParametersSchema);

const fields = PutRuntimeConfigBodySchema.shape;

/** The player settings form (`PUT …/runtime-config`); lists of hosts and parameters are text. */
export const PlayerSettingsFormSchema = z.object({
  aspectRatio: z.string().trim().pipe(AspectRatioSchema),
  orientation: fields.orientation,
  isFullscreenAllowed: z.boolean(),
  isDesktopOnly: z.boolean(),
  loadingTimeoutSeconds: z
    .number({ message: 'Enter a number of seconds.' })
    .int('Enter a whole number of seconds.')
    .min(LOADING_TIMEOUT_SECONDS.min, `Use at least ${LOADING_TIMEOUT_SECONDS.min} seconds.`)
    .max(LOADING_TIMEOUT_SECONDS.max, `Use at most ${LOADING_TIMEOUT_SECONDS.max} seconds.`),
  minMemoryMb: z
    .number()
    .int('Enter a whole number of megabytes.')
    .min(1, 'Use at least 1 MB, or leave it empty.')
    .max(16_384, 'Use at most 16,384 MB.')
    .nullable(),
  iframePermissions: fields.iframePermissions,
  sandboxFlags: fields.sandboxFlags,
  isCrossOriginIsolated: z.boolean(),
  sdkCapabilities: fields.sdkCapabilities,
  networkAllowlist: HostLinesSchema,
  imageSources: HostLinesSchema,
  mediaSources: HostLinesSchema,
  fontSources: HostLinesSchema,
  runtimeParameters: ParameterLinesSchema,
});

export type PlayerSettingsValues = z.input<typeof PlayerSettingsFormSchema>;
export type PlayerSettingsOutput = z.output<typeof PlayerSettingsFormSchema>;

/** The form's values for the configuration as the API gives it. */
export function playerSettingsOf(config: RuntimeConfig): PlayerSettingsValues {
  return {
    aspectRatio: config.aspectRatio,
    orientation: config.orientation,
    isFullscreenAllowed: config.isFullscreenAllowed,
    isDesktopOnly: config.isDesktopOnly,
    loadingTimeoutSeconds: config.loadingTimeoutSeconds,
    minMemoryMb: config.minMemoryMb,
    iframePermissions: config.iframePermissions,
    sandboxFlags: config.sandboxFlags,
    isCrossOriginIsolated: config.isCrossOriginIsolated,
    sdkCapabilities: config.sdkCapabilities,
    networkAllowlist: config.networkAllowlist.join('\n'),
    imageSources: config.extraHeaders.imageSources.join('\n'),
    mediaSources: config.extraHeaders.mediaSources.join('\n'),
    fontSources: config.extraHeaders.fontSources.join('\n'),
    runtimeParameters: Object.entries(config.runtimeParameters)
      .map(([name, value]) => `${name}=${value}`)
      .join('\n'),
  };
}

/** The save body: the whole configuration, from the version the form loaded (`null`: the defaults). */
export function playerSettingsBody(
  values: PlayerSettingsOutput,
  updatedAt: string | null,
): PutRuntimeConfigBody {
  const { imageSources, mediaSources, fontSources, ...rest } = values;
  return { ...rest, extraHeaders: { imageSources, mediaSources, fontSources }, updatedAt };
}

/**
 * What the admin reads for each failed check of an external address
 * (kyp/adminpanel/game-management-flow.md section 2b). `BAD_STATUS` shows the API's reason instead, which
 * names the status the page answered.
 */
export const EXTERNAL_FAILURE_MESSAGES: Record<ExternalCheckFailure, string> = {
  NOT_HTTPS: 'The address must start with https://.',
  DOMAIN_NOT_ALLOWED: 'This domain is not on the allowed list.',
  PRIVATE_ADDRESS: 'This address points to a private network and cannot be used.',
  UNREACHABLE: 'We could not reach this address.',
  TOO_MANY_REDIRECTS: 'This address redirects too many times.',
  BAD_STATUS: 'The page did not answer as a game page should.',
  NOT_HTML: 'This address does not lead to a web page.',
  EMBEDDING_REFUSED:
    'This site does not allow its games to be embedded. Ask the owner for an embeddable link.',
};

/** The line for a failed check: the API's own reason for a bad status, else the fixed message. */
export function externalFailureText(failure: ExternalCheckFailure, reason: string | null): string {
  return failure === 'BAD_STATUS' && reason !== null ? reason : EXTERNAL_FAILURE_MESSAGES[failure];
}
