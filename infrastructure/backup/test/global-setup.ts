/**
 * Runs once before the backup image's tests: hands them the image to run (`inject('backupImage')`). That is
 * BACKUP_TEST_IMAGE when set (an image already built, as `pnpm backup:check` does), otherwise the image is
 * built here from infrastructure/docker/backup.Dockerfile.
 */
import type { TestProject } from 'vitest/node';

import { buildBackupImage } from './support/docker.js';

declare module 'vitest' {
  export interface ProvidedContext {
    backupImage: string;
  }
}

export function setup({ provide }: TestProject): void {
  const given = process.env.BACKUP_TEST_IMAGE;
  provide('backupImage', given === undefined || given === '' ? buildBackupImage() : given);
}
