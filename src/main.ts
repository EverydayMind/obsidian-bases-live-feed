import { App, Notice, Plugin } from "obsidian";
import { registerToggleTask } from "./commands/toggle-task";
import { FeedView, FeedViewType } from "./feed-view";
import { LiveFeedSettings, LiveFeedSettingTab, readSettings } from "./settings";
import { viewOptions } from "./view-options";

interface PrivateApp {
  internalPlugins?: {
    getEnabledPluginById?(
      id: string,
    ): { getRegistration?(viewId: string): unknown } | null;
  };
}

export default class LiveFeedPlugin extends Plugin {
  settings: LiveFeedSettings = readSettings(null);

  async onload() {
    // Bases restored at startup need the view type before settings load.
    this.registerFeedView();
    this.settings = readSettings(await this.loadData());
    registerToggleTask(this, () => this.settings.reuseTasksHotkey);
    this.addSettingTab(new LiveFeedSettingTab(this.app, this));
  }

  private registerFeedView() {
    // Registering an ID twice succeeds, but unloading either plugin would then
    // remove the view of both. Obsidian offers no way to undo it, so look first.
    const bases = (
      this.app as App & PrivateApp
    ).internalPlugins?.getEnabledPluginById?.("bases");
    if (bases?.getRegistration?.(FeedViewType)) {
      new Notice(
        "Live Feed for Bases: another plugin already provides this view.",
      );
      return;
    }

    // Bases can keep the current view alive when the plugin is disabled.
    const views = new Set<FeedView>();
    this.register(() => {
      for (const view of views) view.onPluginDisabled();
      views.clear();
    });
    const registered = this.registerBasesView(FeedViewType, {
      name: "Live Feed",
      icon: "lucide-newspaper",
      factory: (controller, containerEl) => {
        const view = new FeedView(controller, containerEl);
        views.add(view);
        view.register(() => views.delete(view));
        return view;
      },
      options: viewOptions,
    });
    if (!registered) {
      new Notice(
        "Live Feed for Bases: turn on the Bases core plugin, then turn this plugin off and on again.",
      );
    }
  }
}
