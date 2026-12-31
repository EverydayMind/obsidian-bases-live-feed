import { Plugin } from "obsidian";
import { FeedView, FeedViewType } from "./feed-view";

export default class ObsidianFeedPlugin extends Plugin {
  onload() {
    // Bases can keep the current view alive when the plugin is disabled.
    const views = new Set<FeedView>();
    this.register(() => {
      for (const view of views) view.onPluginDisabled();
      views.clear();
    });
    this.registerBasesView(FeedViewType, {
      name: "Feed",
      icon: "lucide-newspaper",
      factory: (controller, containerEl) => {
        const view = new FeedView(controller, containerEl);
        views.add(view);
        view.register(() => views.delete(view));
        return view;
      },
      options: () => [
        {
          key: "showProperties",
          type: "toggle",
          displayName: "Show note properties (experimental)",
          default: false,
        },
      ],
    });
  }
}
