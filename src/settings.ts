import { App, PluginSettingTab, Setting } from "obsidian";
import type LiveFeedPlugin from "./main";

export interface LiveFeedSettings {
  reuseTasksHotkey: boolean;
}

export function readSettings(data: unknown): LiveFeedSettings {
  const stored = (data ?? {}) as Partial<LiveFeedSettings>;
  return { reuseTasksHotkey: stored.reuseTasksHotkey !== false };
}

export class LiveFeedSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: LiveFeedPlugin,
  ) {
    super(app, plugin);
  }

  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName("Use the Tasks hotkey in the feed")
      .setDesc(
        createFragment((el) => {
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
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.reuseTasksHotkey)
          .onChange(async (value) => {
            this.plugin.settings.reuseTasksHotkey = value;
            await this.plugin.saveData(this.plugin.settings);
          }),
      );
  }
}
