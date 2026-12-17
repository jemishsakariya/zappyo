/**
 * Docker helpers for the backup image's tests: run a command and get its exit code and output, build the
 * image, and run the image the way docker-compose.prod.yml does (read-only, no capabilities, its own user).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../../..');

export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Run `docker` with the given arguments; never throws on a non-zero exit. */
export function docker(args: readonly string[], input?: string): CommandResult {
  const result = spawnSync('docker', args, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...(input === undefined ? {} : { input }),
  });
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr };
}

/** Run `docker` and return its standard output; throws with its error output on a non-zero exit. */
export function dockerOutput(args: readonly string[], input?: string): string {
  const result = docker(args, input);
  if (result.status !== 0) {
    throw new Error(`docker ${args.slice(0, 3).join(' ')}… failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/** Build the image from infrastructure/docker/backup.Dockerfile and return its tag. */
export function buildBackupImage(): string {
  const tag = 'zappyo-backup:integration-test';
  dockerOutput(['build', '-q', '-f', 'infrastructure/docker/backup.Dockerfile', '-t', tag, '.']);
  return tag;
}

export interface BackupRunOptions {
  image: string;
  network: string;
  stateVolume: string;
  workVolume: string;
  environment: Readonly<Record<string, string>>;
  /** A host file mounted read-only as the age identity (restore only). */
  identityFile?: string;
}

/** Run one zappyo-backup command in the image, with the container rules of docker-compose.prod.yml. */
export function runBackup(command: readonly string[], options: BackupRunOptions): CommandResult {
  const environment = Object.entries(options.environment).flatMap(([name, value]) => [
    '--env',
    `${name}=${value}`,
  ]);
  const identity =
    options.identityFile === undefined
      ? []
      : ['--volume', `${options.identityFile}:/run/secrets/backup-age-identity:ro`];
  return docker([
    'run',
    '--rm',
    '--network',
    options.network,
    '--read-only',
    '--tmpfs',
    '/tmp:size=64m,mode=1777',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges:true',
    '--volume',
    `${options.stateVolume}:/var/lib/zappyo-backup`,
    '--volume',
    `${options.workVolume}:/var/cache/zappyo-backup`,
    ...identity,
    ...environment,
    options.image,
    ...command,
  ]);
}

/** The files in a volume, as `find` lists them inside the image (relative paths, sorted). */
export function filesInVolume(image: string, volume: string): string[] {
  const listing = dockerOutput([
    'run',
    '--rm',
    '--volume',
    `${volume}:/inspect:ro`,
    '--entrypoint',
    'find',
    image,
    '/inspect',
    '-mindepth',
    '1',
    '-type',
    'f',
  ]);
  return listing
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace('/inspect/', ''))
    .sort();
}

/** The modification time (seconds) of a file in a volume, or `null` when it is not there. */
export function modifiedSecondsInVolume(
  image: string,
  volume: string,
  file: string,
): number | null {
  const result = docker([
    'run',
    '--rm',
    '--volume',
    `${volume}:/inspect:ro`,
    '--entrypoint',
    'stat',
    image,
    '-c',
    '%Y',
    `/inspect/${file}`,
  ]);
  return result.status === 0 ? Number(result.stdout.trim()) : null;
}
