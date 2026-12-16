/**
 * @zappyo/email-templates: every email Zappyo sends (decision 0028 section 6). The worker renders to send;
 * the API renders the admin's email preview with the same function.
 */
export { renderEmail } from './render-email.js';
export {
  escapeHtml,
  formatUtc,
  oneLine,
  renderLayout,
  type EmailDetail,
  type EmailLayout,
  type RenderedEmail,
} from './layout.js';
