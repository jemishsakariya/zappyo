import { UploadsSettingsSchema, type UploadsSettings } from '@zappyo/validation';
import { z } from 'zod';

import { linesOf, wholeNumber } from './settings-form';

/*
 * The Game uploads screen (P7-AD-07, settings group `uploads`; kyp/backend/game-pipeline.md sections 4 and
 * 6): the size, file-count and compression limits of a game build, the file types a build may never hold,
 * the largest media file and how long an unfinished upload is kept. Sizes are shown in MB; the group keeps
 * bytes.
 */

export const UploadsSettingsGroupSchema = z.object({
  values: UploadsSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type UploadsSettingsGroup = z.infer<typeof UploadsSettingsGroupSchema>;

const MB = 1024 * 1024;
/** 20 GB, the largest build size the group allows. */
export const MAX_BUILD_MB = 20 * 1024;
/** 1 GB, the largest media file the group allows. */
export const MAX_MEDIA_MB = 1024;
const MAX_EXTENSIONS = 200;
const EXTENSION = /^\.[a-z0-9]{1,20}$/u;

/** File types, one per line: each line checked on its own, lowercased, a missing dot added. */
export const ExtensionLinesSchema = z
  .string()
  .transform((text) =>
    linesOf(text).map((line) => {
      const lower = line.toLowerCase();
      return lower.startsWith('.') ? lower : `.${lower}`;
    }),
  )
  .superRefine((extensions, context) => {
    if (extensions.length > MAX_EXTENSIONS) {
      context.addIssue({
        code: 'custom',
        message: `Use at most ${String(MAX_EXTENSIONS)} file types.`,
      });
      return;
    }
    const seen = new Set<string>();
    extensions.forEach((extension, index) => {
      if (!EXTENSION.test(extension)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${String(index + 1)}: use a file type such as .php (letters and digits only).`,
        });
      } else if (seen.has(extension)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${String(index + 1)}: ${extension} is there twice.`,
        });
      } else {
        seen.add(extension);
      }
    });
  });

export const UploadsFormSchema = z
  .object({
    maxArchiveMb: wholeNumber('MB', 1, MAX_BUILD_MB),
    maxExtractedMb: wholeNumber('MB', 1, MAX_BUILD_MB),
    maxSingleFileMb: wholeNumber('MB', 1, MAX_BUILD_MB),
    maxFileCount: wholeNumber('files', 1, 100_000),
    maxCompressionRatio: wholeNumber('times', 2, 1_000),
    forbiddenFileExtensions: ExtensionLinesSchema,
    maxMediaMb: wholeNumber('MB', 1, MAX_MEDIA_MB),
    sessionLifetimeHours: wholeNumber('hours', 1, 168),
  })
  .refine((values) => values.maxSingleFileMb <= values.maxExtractedMb, {
    message: 'The largest single file cannot be bigger than the largest build once extracted.',
    path: ['maxSingleFileMb'],
  });
export type UploadsValues = z.input<typeof UploadsFormSchema>;
export type UploadsOutput = z.output<typeof UploadsFormSchema>;

/** Bytes as whole MB, at least 1 (the group's smallest limit). */
function megabytes(bytes: number): number {
  return Math.max(1, Math.round(bytes / MB));
}

export function uploadsValuesOf(settings: UploadsSettings): UploadsValues {
  return {
    maxArchiveMb: megabytes(settings.maxArchiveBytes),
    maxExtractedMb: megabytes(settings.maxExtractedBytes),
    maxSingleFileMb: megabytes(settings.maxSingleFileBytes),
    maxFileCount: settings.maxFileCount,
    maxCompressionRatio: settings.maxCompressionRatio,
    forbiddenFileExtensions: settings.forbiddenFileExtensions.join('\n'),
    maxMediaMb: megabytes(settings.maxMediaBytes),
    sessionLifetimeHours: settings.sessionLifetimeHours,
  };
}

/** The group's values for a save: MB back to bytes. */
export function uploadsSettingsOf(values: UploadsOutput): UploadsSettings {
  return {
    maxArchiveBytes: values.maxArchiveMb * MB,
    maxExtractedBytes: values.maxExtractedMb * MB,
    maxSingleFileBytes: values.maxSingleFileMb * MB,
    maxFileCount: values.maxFileCount,
    maxCompressionRatio: values.maxCompressionRatio,
    forbiddenFileExtensions: values.forbiddenFileExtensions,
    maxMediaBytes: values.maxMediaMb * MB,
    sessionLifetimeHours: values.sessionLifetimeHours,
  };
}

/** The API's field names (bytes) as the form calls them (MB). */
export const UPLOADS_FORM_FIELDS: Readonly<Record<string, string>> = {
  maxArchiveBytes: 'maxArchiveMb',
  maxExtractedBytes: 'maxExtractedMb',
  maxSingleFileBytes: 'maxSingleFileMb',
  maxMediaBytes: 'maxMediaMb',
};
