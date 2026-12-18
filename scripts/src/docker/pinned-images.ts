/**
 * The outside images (base images and services) the release images and the production stack are made from.
 * Each is named by tag and digest (P8-PL-14, decision 0037), so a rebuild cannot pick up a different image
 * unseen; Dependabot proposes the next digest. `infrastructure/docker/pinned-images.sh` prints the same list
 * for CI to pull ahead of a build.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const DOCKERFILE_FOLDER = 'infrastructure/docker';

/** The Compose files whose outside images must be pinned (the development `docker-compose.yml` is not). */
export const PINNED_COMPOSE_FILES = [
  'docker-compose.prod.yml',
  'infrastructure/production/check/compose.check.yml',
  'infrastructure/production/check/compose.check-players.yml',
  'infrastructure/production/check/compose.e2e.yml',
  'infrastructure/backup/check/compose.backup-check.yml',
] as const;

const DIGEST = /@sha256:[0-9a-f]{64}$/;
const FROM_LINE = /^FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?\s*$/i;
const IMAGE_LINE = /^\s*image:\s*(\S+)\s*$/;

/** One image named in a file. */
export interface ImageReference {
  file: string;
  reference: string;
}

/** The images a Dockerfile starts its stages from, leaving out its own earlier stages. */
export function imagesInDockerfile(text: string): string[] {
  const stages = new Set<string>();
  const images: string[] = [];
  for (const line of text.split('\n')) {
    const match = FROM_LINE.exec(line.trim());
    const image = match?.[1];
    if (image === undefined) continue;
    if (!stages.has(image)) images.push(image);
    const stage = match?.[2];
    if (stage !== undefined) stages.add(stage);
  }
  return images;
}

/** The outside images of a Compose file: our own release images (named from variables) are left out. */
export function imagesInCompose(text: string): string[] {
  return text
    .split('\n')
    .map((line) => IMAGE_LINE.exec(line)?.[1])
    .filter((image): image is string => image !== undefined && !image.includes('${'));
}

/** Whether an image is named by its digest. */
export function isPinned(reference: string): boolean {
  return DIGEST.test(reference);
}

/** Every outside image of the Dockerfiles and the production Compose files, with the file naming it. */
export function readOutsideImages(root: string = ROOT): ImageReference[] {
  const dockerfiles = readdirSync(path.join(root, DOCKERFILE_FOLDER))
    .filter((name) => name.endsWith('.Dockerfile'))
    .sort()
    .map((name) => path.join(DOCKERFILE_FOLDER, name));
  const read = (file: string): string => readFileSync(path.join(root, file), 'utf8');
  return [
    ...dockerfiles.flatMap((file) =>
      imagesInDockerfile(read(file)).map((reference) => ({ file, reference })),
    ),
    ...PINNED_COMPOSE_FILES.flatMap((file) =>
      imagesInCompose(read(file)).map((reference) => ({ file, reference })),
    ),
  ];
}

/** The pinned reference of an image, by its name without tag (`dxflrs/garage`), as the stack runs it. */
export function pinnedImageOf(name: string, root: string = ROOT): string {
  const found = readOutsideImages(root).find(({ reference }) => reference.startsWith(`${name}:`));
  if (found === undefined) {
    throw new Error(
      `No outside image named ${name} in the Dockerfiles or the production Compose files.`,
    );
  }
  return found.reference;
}
