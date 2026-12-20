import {
  ConsentSettingsSchema,
  ConsentToolSchema,
  COOKIEBOT_ID_REQUIRED_MESSAGE,
  CookiebotDomainGroupIdSchema,
  WithoutConsentSchema,
  type AdminConsentSettings,
  type SaveConsentSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

/** The message for an id that is not a UUID, as the API says it. */
function cookiebotIdProblem(toolId: string): string | null {
  if (toolId === '') {
    return COOKIEBOT_ID_REQUIRED_MESSAGE;
  }
  const result = CookiebotDomainGroupIdSchema.safeParse(toolId);
  return result.success ? null : (result.error.issues[0]?.message ?? COOKIEBOT_ID_REQUIRED_MESSAGE);
}

/**
 * The consent form (P5-AD-09). The tool id is a text box: empty means none. Cookiebot needs its Domain
 * Group ID, a UUID (P8-AD-17).
 */
export const ConsentFormSchema = z
  .object({
    requireConsent: z.boolean(),
    tool: ConsentToolSchema,
    toolId: z.string().trim(),
    withoutConsent: WithoutConsentSchema,
  })
  .superRefine((values, context) => {
    if (values.tool === 'COOKIEBOT') {
      const problem = cookiebotIdProblem(values.toolId);
      if (problem !== null) {
        context.addIssue({ code: 'custom', path: ['toolId'], message: problem });
      }
      return;
    }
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
