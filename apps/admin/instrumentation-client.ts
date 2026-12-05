/**
 * Runs in the browser before the admin panel becomes interactive.
 *
 * Zod compiles object schemas with `new Function` unless told not to, and tests whether it may by calling
 * `Function("")` once. The Content Security Policy forbids `eval` (kyp/adminpanel/security.md section 4),
 * so the browser would report a violation. Forms and API responses are small, so the interpreted mode
 * costs nothing that matters.
 */
import { z } from 'zod';

z.config({ jitless: true });
