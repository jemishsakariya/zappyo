/**
 * Feature flags (P7-BE-11; decision 0030 section 7): the `features` settings group switches whole features
 * off. A route names its feature with `config: { feature: 'ratings' }`; while that flag is off it answers
 * `403 FEATURE_DISABLED` before anything else runs. The flags come from the cached public settings, which a
 * saved `features` group clears at once (tag `settings`).
 *
 * If the settings cannot be read, the request goes through (as maintenance mode does): a broken settings
 * read must not switch features off.
 */
import { FeatureFlagSchema, type FeatureFlag, type PublicSettings } from '@zappyo/validation';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The feature flag this route belongs to; the route answers `403 FEATURE_DISABLED` while it is off. */
    feature?: FeatureFlag;
  }
}

export interface FeatureFlags {
  /** Whether a feature is on. A flag never saved is on (its default); an unknown name throws. */
  isFeatureEnabled(flag: string): Promise<boolean>;
}

/** The flag a name stands for. An unknown name is a programming error. */
export function featureFlagOf(name: string): FeatureFlag {
  const parsed = FeatureFlagSchema.safeParse(name);
  if (!parsed.success) {
    throw new Error(`There is no feature flag named "${name}".`);
  }
  return parsed.data;
}

export function createFeatureFlags({
  readSettings,
}: {
  /** The public settings: their `features` are the saved group, or its defaults while it was never saved. */
  readSettings: () => Promise<Pick<PublicSettings, 'features'>>;
}): FeatureFlags {
  return {
    async isFeatureEnabled(flag) {
      const name = featureFlagOf(flag);
      return (await readSettings()).features[name];
    },
  };
}

export function registerFeatureFlags(app: ZappyoApp, { flags }: { flags: FeatureFlags }): void {
  app.addHook('onRequest', async (request) => {
    const { feature } = request.routeOptions.config;
    if (feature === undefined) {
      return;
    }
    let isEnabled: boolean;
    try {
      isEnabled = await flags.isFeatureEnabled(feature);
    } catch (error) {
      request.log.warn(
        { err: error, feature },
        'could not read the feature flags; letting through',
      );
      return;
    }
    if (!isEnabled) {
      throw new ForbiddenError('FEATURE_DISABLED', 'This feature is switched off.');
    }
  });
}
