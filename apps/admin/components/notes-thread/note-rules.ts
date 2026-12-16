/*
 * The rules of a new internal note (P6-AD-01): plain text with something in it, within the length the API
 * takes. The ends are trimmed before the check and before sending, so a note of spaces is empty.
 */

/** The note as it is sent: the text without spaces or blank lines at its ends. */
export function cleanNote(text: string): string {
  return text.trim();
}

/** Why this text cannot be added as a note, or `null` when it can. */
export function noteProblem(text: string, maxLength: number): string | null {
  const note = cleanNote(text);
  if (note === '') {
    return 'Write the note first.';
  }
  if (note.length > maxLength) {
    return `Keep the note within ${maxLength.toLocaleString('en')} characters.`;
  }
  return null;
}
