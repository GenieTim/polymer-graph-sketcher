import type { Command, CommandRegistry } from "../core/CommandRegistry";

/** The parts of a shortcut like `Mod+Shift+Z` */
interface Shortcut {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function parseShortcut(shortcut: string): Shortcut {
  // The plus sign separates the parts, but can also be the key
  const key = shortcut.endsWith("+") ? "+" : shortcut.slice(shortcut.lastIndexOf("+") + 1);
  const modifiers = shortcut.slice(0, shortcut.length - key.length).split("+");
  return {
    mod: modifiers.includes("Mod"),
    shift: modifiers.includes("Shift"),
    alt: modifiers.includes("Alt"),
    key: key.toLowerCase(),
  };
}

/**
 * Check whether a key press is the given shortcut, independent of the keyboard layout
 */
export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const { mod, shift, alt, key } = parseShortcut(shortcut);
  if ((event.ctrlKey || event.metaKey) !== mod || event.altKey !== alt) {
    return false;
  }
  const pressed = event.key.toLowerCase();

  if (/^[a-z]$/.test(key)) {
    // Keyboards for other scripts do not report Latin letters
    const isLatin = pressed.length !== 1 || pressed.charCodeAt(0) < 128;
    return event.shiftKey === shift && (isLatin ? pressed === key : event.code === `Key${key.toUpperCase()}`);
  }
  if (/^\d$/.test(key)) {
    // With Shift, the same key gives different symbols, or only then gives the digit
    return shift
      ? event.shiftKey && event.code === `Digit${key}`
      : pressed === key || (!event.shiftKey && event.code === `Digit${key}`);
  }
  if (key.length === 1) {
    // Whether symbols need Shift depends on the keyboard
    return pressed === key && (event.shiftKey || !shift);
  }
  return pressed === key && event.shiftKey === shift;
}

/**
 * Find the command that a key press is the shortcut of
 */
export function findCommandByKey(commands: CommandRegistry, event: KeyboardEvent): Command | null {
  return (
    commands
      .getAll()
      .find(({ shortcuts }) => shortcuts?.some((shortcut) => matchesShortcut(event, shortcut))) ??
    null
  );
}

const KEY_NAMES: Record<string, string> = {
  escape: "Esc",
  "-": "\u2212",
  arrowleft: "\u2190",
  arrowright: "\u2192",
  arrowup: "\u2191",
  arrowdown: "\u2193",
};
const MAC_KEY_NAMES: Record<string, string> = { backspace: "\u232B", delete: "\u2326" };

/**
 * Get a shortcut as shown to the user, e.g. `⌘⇧Z` on macOS and `Ctrl+Shift+Z` elsewhere
 */
export function formatShortcut(shortcut: string, mac: boolean = isMac()): string {
  const { mod, shift, alt, key } = parseShortcut(shortcut);
  const name =
    (mac ? MAC_KEY_NAMES[key] : undefined) ??
    KEY_NAMES[key] ??
    key.charAt(0).toUpperCase() + key.slice(1);
  const modifiers = [
    ...(mod ? [mac ? "\u2318" : "Ctrl"] : []),
    ...(alt ? [mac ? "\u2325" : "Alt"] : []),
    ...(shift ? [mac ? "\u21E7" : "Shift"] : []),
  ];
  return [...modifiers, name].join(mac ? "" : "+");
}
