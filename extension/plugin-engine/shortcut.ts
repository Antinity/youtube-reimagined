// Shortcuts are stored as text such as "Ctrl+Alt+B": modifiers in a fixed order, then one key.
// Keys come from KeyboardEvent.code, so Alt or Shift never changes the key and layouts match.
const modifiers = [['ctrlKey', 'Ctrl'], ['altKey', 'Alt'], ['shiftKey', 'Shift'], ['metaKey', 'Meta']] as const;
const modifierNames: readonly string[] = modifiers.map(([, name]) => name);
const punctuation: Readonly<Record<string, string>> = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
};
const named = new Set([
  'Space', 'Enter', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
const punctuationKeys = new Set(Object.values(punctuation));

function isKey(key: string) {
  return /^[A-Z0-9]$/.test(key) || /^F(?:[1-9]|1\d|2[0-4])$/.test(key) || named.has(key) || punctuationKeys.has(key);
}

function keyFromCode(code: string): string | undefined {
  const character = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
  if (character) return character[1] ?? character[2];
  if (/^F(?:[1-9]|1\d|2[0-4])$/.test(code) || named.has(code)) return code;
  return Object.hasOwn(punctuation, code) ? punctuation[code] : undefined;
}

/** Returns the shortcut a key press represents, or undefined for modifier-only or unsupported keys. */
export function shortcutFromEvent(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>) {
  const key = keyFromCode(event.code);
  if (!key) return undefined;
  return [...modifiers.filter(([property]) => event[property]).map(([, name]) => name), key].join('+');
}

/** An empty string means no shortcut. */
export function isValidShortcut(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  const parts = value.split('+');
  const key = parts.pop()!;
  const order = parts.map((part) => modifierNames.indexOf(part));
  return isKey(key) && order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]!));
}
