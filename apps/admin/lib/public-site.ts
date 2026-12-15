/*
 * What the admin is told about the public website after a change it shows (kyp/adminpanel/conventions.md
 * section 4). The website's cached pages are refreshed by the API within seconds (P3-BE-07, P3-BE-08).
 */

/** Added to the success toast of every change the website shows. */
export const WEBSITE_UPDATE_NOTE = 'The website updates within a few seconds.';

/**
 * A save's toast: "Game saved. The website updates within a few seconds." when the item is on the website,
 * the plain message otherwise.
 */
export function savedMessageFor(message: string, isOnWebsite: boolean): string {
  return isOnWebsite ? `${message}. ${WEBSITE_UPDATE_NOTE}` : message;
}
