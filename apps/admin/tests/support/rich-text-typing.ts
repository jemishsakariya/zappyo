/** Typing into the rich-text editor in browser tests. */
import type { Page } from '@playwright/test';

/**
 * Types into the focused rich-text editor one key at a time, with a short pause between keys. Firefox,
 * driven at full speed, can lose the key that follows a space while the editor reads the last change
 * ("Jump over" arrived as "Jumpver"); a person never types that fast.
 */
export async function typeInEditor(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text, { delay: 30 });
}
