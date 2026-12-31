import { App, Keymap } from "obsidian";

interface PrivateApp {
  hotkeyManager?: {
    bake?(): void;
    bakedHotkeys?: unknown[];
    bakedIds?: string[];
  };
  commands?: {
    commands?: Record<string, { checkCallback?(checking: boolean): unknown }>;
  };
}
const matcher = Keymap as unknown as {
  isMatch?(hotkey: unknown, context: unknown): boolean;
};

export function hotkeyContext(event: KeyboardEvent) {
  const held = [
    event.altKey && "Alt",
    event.ctrlKey && "Ctrl",
    event.metaKey && "Meta",
    event.shiftKey && "Shift",
  ];
  // Letters and digits must match under a Hangul layout, where event.key is a jamo.
  // Obsidian matches by keyCode too. event.code would differ on layouts such as Dvorak.
  const code = event.keyCode;
  const latin = (code >= 65 && code <= 90) || (code >= 48 && code <= 57);
  return {
    modifiers: held.filter(Boolean).join(","),
    key: event.key,
    vkey: latin ? String.fromCharCode(code) : event.key,
  };
}

/** The command Obsidian runs for this key: the first registered match wins. */
export function winningCommandId(
  app: App,
  event: KeyboardEvent,
): string | null {
  const { hotkeyManager, commands } = app as unknown as PrivateApp;
  if (
    typeof matcher.isMatch !== "function" ||
    typeof hotkeyManager?.bake !== "function"
  )
    return null;
  hotkeyManager.bake();
  const { bakedHotkeys, bakedIds } = hotkeyManager;
  if (!Array.isArray(bakedHotkeys) || !Array.isArray(bakedIds)) return null;
  const context = hotkeyContext(event);
  const index = bakedHotkeys.findIndex(
    (hotkey, i) =>
      !!commands?.commands?.[bakedIds[i]] && matcher.isMatch?.(hotkey, context),
  );
  return index < 0 ? null : bakedIds[index];
}
