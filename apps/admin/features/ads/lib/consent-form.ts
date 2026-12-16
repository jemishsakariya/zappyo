import {
  ConsentSettingsSchema,
  ConsentToolSchema,
  WithoutConsentSchema,
  type AdminConsentSettings,
  type SaveConsentSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

/** The consent form (P5-AD-09). The tool id is a text box: empty means none. */
export const ConsentFormSchema = z
  .object({
    requireConsent: z.boolean(),
    tool: ConsentToolSchema,
    toolId: z.string().trim(),
    withoutConsent: WithoutConsentSchema,
  })
  .superRefine((values, context) => {
    if (values.toolId === '' || values.tool === 'NONE') {
      return;
    }
    const result = ConsentSettingsSchema.shape.toolId.safeParse(values.toolId);
    if (!result.success) {
      context.addIssue({
        code: 'custom',
        path: ['toolId'],
        message: 'Use the id as the consent tool shows it: letters, digits, - and _ only.',
      });
    }
  });

export type ConsentValues = z.input<typeof ConsentFormSchema>;

export function consentValuesOf(loaded: AdminConsentSettings): ConsentValues {
  return {
    requireConsent: loaded.requireConsent,
    tool: loaded.tool,
    toolId: loaded.toolId ?? '',
    withoutConsent: loaded.withoutConsent,
  };
}

/** The body of `PUT /ads/consent`. Without a tool there is no tool id. */
export function consentBodyOf(
  values: ConsentValues,
  current: AdminConsentSettings,
): SaveConsentSettingsBody {
  const toolId = values.toolId.trim();
  return {
    requireConsent: values.requireConsent,
    tool: values.tool,
    toolId: values.tool === 'NONE' || toolId === '' ? null : toolId,
    withoutConsent: values.withoutConsent,
    updatedAt: current.updatedAt,
  };
}
