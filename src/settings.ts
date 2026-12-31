import { PluginSettingTab, type SettingDefinitionItem } from "obsidian";

export interface LiveFeedSettings {
  reuseTasksHotkey: boolean;
}

export function readSettings(data: unknown): LiveFeedSettings {
  const stored = (data ?? {}) as Partial<LiveFeedSettings>;
  return { reuseTasksHotkey: stored.reuseTasksHotkey !== false };
}

// The base class reads and saves plugin.settings by the key of each control.
export class LiveFeedSettingTab extends PluginSettingTab {
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Use the Tasks hotkey in the feed",
        desc: createFragment((el) => {
          el.appendText("Runs ");
          el.createEl("strong", { text: "Tasks: Toggle task done" });
          el.appendText(" on the note you are editing in the feed. ");
          el.appendText("To use another hotkey, assign one to ");
          el.createEl("strong", {
            text: "Live Feed for Bases: Toggle task done",
          });
          el.appendText(" in ");
          el.createEl("strong", { text: "Settings → Hotkeys" });
          el.appendText(".");
        }),
        control: { type: "toggle", key: "reuseTasksHotkey" },
      },
    ];
  }
}
