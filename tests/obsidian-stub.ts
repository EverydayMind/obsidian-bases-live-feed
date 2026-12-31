// Runtime values that the tested modules read from the obsidian package.
interface Hotkey {
  modifiers: string | null;
  key: string | null;
}

export const Keymap = {
  isMatch: (hotkey: Hotkey, context: Hotkey & { vkey: string }) =>
    (hotkey.modifiers === null || hotkey.modifiers === context.modifiers) &&
    (!hotkey.key ||
      hotkey.key === context.vkey ||
      hotkey.key.toLowerCase() === context.key?.toLowerCase()),
};
