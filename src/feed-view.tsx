import { BasesView, QueryController } from "obsidian";
import { createRef, StrictMode } from "react";
import { createRoot, Root } from "react-dom/client";
import { AppContext } from "./context";
import { FeedNavigation, FeedReactView } from "./FeedReactView";
import { readViewOptions } from "./view-options";

export const FeedViewType = "bases-live-feed-view";

const titleOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

export class FeedView extends BasesView {
  type = FeedViewType;
  private readonly containerEl: HTMLElement;
  private readonly navigation = createRef<FeedNavigation>();
  private root: Root | null = null;

  constructor(
    controller: QueryController,
    private readonly scrollEl: HTMLElement,
  ) {
    super(controller);
    this.containerEl = scrollEl.createDiv({
      cls: "bases-live-feed-container",
      attr: { tabindex: 0 },
    });
    this.registerDomEvent(this.containerEl, "keydown", (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key !== "PageUp" && event.key !== "PageDown") return;
      const target = event.target as HTMLElement;
      if (target.closest(".bases-live-feed-entry-content, input, textarea, select"))
        return;
      event.preventDefault();
      this.navigation.current?.move(event.key === "PageDown" ? 1 : -1);
    });
  }

  onunload(): void {
    this.root?.unmount();
    this.root = null;
    this.containerEl.remove();
  }

  onPluginDisabled(): void {
    this.unload();
    if (this.scrollEl.isConnected) {
      this.scrollEl.createDiv({
        cls: "bases-live-feed-empty",
        text: "Reopen this base after enabling Live Feed for Bases.",
      });
    }
  }

  public focus(): void {
    this.containerEl.focus({ preventScroll: true });
  }

  public onDataUpdated(): void {
    if (!this.containerEl.parentElement) return;
    // Bases pre-sorts the results and creates new BasesEntry objects on every
    // save. Keep the TFile identity so a refresh doesn't reopen the editors.
    const files = (this.data?.data ?? [])
      .map((entry) => entry.file)
      .filter((file) => file.extension === "md");
    if (!this.config.getSort()?.length) {
      files.sort((a, b) => titleOrder.compare(a.basename, b.basename));
    }

    const options = readViewOptions((key) => this.config.get(key));
    this.root ??= createRoot(this.containerEl);
    this.root.render(
      <StrictMode>
        <AppContext.Provider value={this.app}>
          <FeedReactView
            ref={this.navigation}
            files={files}
            scrollElement={this.scrollEl}
            showProperties={options.showProperties}
          />
        </AppContext.Provider>
      </StrictMode>,
    );
  }
}
