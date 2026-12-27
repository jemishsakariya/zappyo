/** How long after a key the next one still belongs to the same typed name. */
const TYPING_PAUSE_MS = 1000;

/** How many mounted selects use the guard: the listeners stay until the last one is gone. */
let users = 0;
let typed = { text: '', at: 0 };

/** Whether the browser draws a select's list as part of the page, and can say that it is open. */
function drawsListInPage(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('appearance: base-select') &&
    CSS.supports('selector(:open)')
  );
}

/** The select whose list is open and holds the event's target, if any. */
function openSelectOf(event: Event): HTMLSelectElement | null {
  const select = event.target instanceof Element ? event.target.closest('select') : null;
  return select?.matches(':open') === true ? select : null;
}

/** Scrolling over an open list scrolls the list, also where a dialog locks scrolling. */
function keepScroll(event: Event): void {
  if (openSelectOf(event) !== null) {
    event.stopPropagation();
  }
}

/** Focuses the option the typed name means. One letter pressed again moves to the next with that letter. */
function focusTypedOption(select: HTMLSelectElement, text: string): void {
  const options = [...select.options].filter((option) => !option.disabled);
  const current = options.findIndex((option) => option === document.activeElement);
  const isOneLetter = [...text].every((letter) => letter === text[0]);
  const name = isOneLetter ? text.slice(0, 1) : text;
  const from = isOneLetter ? current + 1 : Math.max(current, 0);
  const inOrder = [...options.slice(from), ...options.slice(0, from)];
  inOrder.find((option) => option.label.trim().toLowerCase().startsWith(name))?.focus();
}

/**
 * Keys in an open list. Esc closes only the list, not the dialog around it. A typed name may hold a space:
 * the browser alone would take that space as "choose" and stop at the first option that fits so far.
 */
function handleKey(event: KeyboardEvent): void {
  const select = openSelectOf(event);
  if (select === null) {
    return;
  }
  if (event.key === 'Escape') {
    event.stopPropagation();
    return;
  }
  const isLetter = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
  const isTyping = typed.text !== '' && event.timeStamp - typed.at < TYPING_PAUSE_MS;
  if (!isLetter || event.isComposing || (event.key === ' ' && !isTyping)) {
    typed = { text: '', at: 0 };
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  typed = {
    text: (isTyping ? typed.text : '') + event.key.toLowerCase(),
    at: event.timeStamp,
  };
  focusTypedOption(select, typed.text);
}

/**
 * Makes the lists that the browser draws in the page (FE-0038) behave like its own: Esc and scrolling stay
 * in the open list, also inside a dialog, and typing a name finds its option. Returns the clean-up.
 */
export function guardOpenSelectLists(): () => void {
  if (!drawsListInPage()) {
    return () => undefined;
  }
  users += 1;
  if (users === 1) {
    // On the window, before a dialog's own listeners on the document.
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('wheel', keepScroll, { capture: true, passive: true });
    window.addEventListener('touchmove', keepScroll, { capture: true, passive: true });
  }
  return () => {
    users -= 1;
    if (users === 0) {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('wheel', keepScroll, true);
      window.removeEventListener('touchmove', keepScroll, true);
    }
  };
}
