/** Small readers for assertions on elements that may be missing (the tests use no DOM matcher library). */

/** The element's text, or `''` when there is no element. */
export function textOf(element: Element | null | undefined): string {
  return element?.textContent ?? '';
}

/** One attribute of the element, or `null` when there is no element or no such attribute. */
export function attributeOf(element: Element | null | undefined, name: string): string | null {
  return element?.getAttribute(name) ?? null;
}
