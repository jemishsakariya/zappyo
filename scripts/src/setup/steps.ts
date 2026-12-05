/**
 * What `pnpm run setup` runs after the services answer, in order (P1-PL-09). Every step is safe to run
 * again: each one only does what is missing.
 */
export interface SetupStep {
  title: string;
  /** A root `package.json` script, run with `pnpm run`. */
  script: string;
}

export const SETUP_STEPS: readonly SetupStep[] = [
  {
    title: 'Generate the Prisma client (the seed and the apps import it)',
    script: 'db:generate',
  },
  {
    title: 'Create the storage role, buckets and access key in Garage',
    script: 'storage:bootstrap',
  },
  { title: 'Apply the database migrations', script: 'db:deploy' },
  {
    title: 'Load the seed data (permissions, roles, settings, the first Super Admin)',
    script: 'db:seed',
  },
];
