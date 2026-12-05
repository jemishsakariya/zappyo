/**
 * Runs in the browser before the website becomes interactive.
 *
 * Zod compiles object schemas with `new Function` unless told not to, and tests whether it may by calling
 * `Function("")` once. Our Content Security Policy forbids `eval` (kyp/frontend/security.md section 3),
 * so the browser would report a violation. The browser parses only small API responses, so the slower
 * interpreted mode costs nothing that matters. The server keeps the compiled mode.
 */
import { z } from 'zod';

z.config({ jitless: true });
