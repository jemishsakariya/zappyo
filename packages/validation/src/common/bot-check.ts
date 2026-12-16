import { z } from 'zod';

/**
 * The bot-check token a protected public form sends in its body (decision 0029): what the Turnstile widget
 * gave the browser. Optional in the schema, so a form without it gets `403 BOT_CHECK_FAILED` from the
 * check, not a validation error. Turnstile tokens are at most 2,048 characters.
 */
export const BotCheckTokenSchema = z.string().max(2_048).optional();
