import { SETTINGS_DEFAULTS, type FeaturesSettings } from '@zappyo/validation';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { describe, expect, it } from 'vitest';

import { registerErrorHandling } from '../../common/errors/index.js';
import { createFeatureFlags, featureFlagOf, registerFeatureFlags } from './features.js';

function flagsReading(features: FeaturesSettings) {
  return createFeatureFlags({ readSettings: () => Promise.resolve({ features }) });
}

describe('feature flags (P7-BE-11)', () => {
  it('refuses a flag name that does not exist', async () => {
    expect(() => featureFlagOf('comments')).toThrow('There is no feature flag named "comments".');
    await expect(
      flagsReading(SETTINGS_DEFAULTS.features).isFeatureEnabled('comments'),
    ).rejects.toThrow(/no feature flag/);
  });

  it('has every feature on while the group was never saved (its defaults)', async () => {
    const flags = flagsReading(SETTINGS_DEFAULTS.features);
    for (const flag of ['ratings', 'favorites', 'gameReports']) {
      expect(await flags.isFeatureEnabled(flag)).toBe(true);
    }
  });

  it('reads a switched-off flag', async () => {
    const flags = flagsReading({ ...SETTINGS_DEFAULTS.features, favorites: false });
    expect(await flags.isFeatureEnabled('favorites')).toBe(false);
    expect(await flags.isFeatureEnabled('ratings')).toBe(true);
  });
});

describe('the feature hook', () => {
  async function appWith(readSettings: () => Promise<{ features: FeaturesSettings }>) {
    const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerErrorHandling(app);
    registerFeatureFlags(app, { flags: createFeatureFlags({ readSettings }) });
    app.get('/rated', { config: { feature: 'ratings' } }, () => ({ data: 'rated' }));
    app.get('/plain', () => ({ data: 'plain' }));
    await app.ready();
    return app;
  }

  it('answers 403 FEATURE_DISABLED on a route of a switched-off feature only', async () => {
    const app = await appWith(() =>
      Promise.resolve({ features: { ...SETTINGS_DEFAULTS.features, ratings: false } }),
    );
    const refused = await app.inject({ url: '/rated' });
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ error: { code: 'FEATURE_DISABLED' } });
    expect((await app.inject({ url: '/plain' })).statusCode).toBe(200);
    await app.close();
  });

  it('lets the request through when the settings cannot be read', async () => {
    const app = await appWith(() => Promise.reject(new Error('Redis and the database are down')));
    expect((await app.inject({ url: '/rated' })).statusCode).toBe(200);
    await app.close();
  });
});
