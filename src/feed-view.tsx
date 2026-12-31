import { BasesView, Notice, QueryController, TFile } from "obsidian";
import { createRef, StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot, Root } from "react-dom/client";
import { AppContext } from "./context";
import { FeedNavigation, FeedReactView } from "./FeedReactView";
import { readGroups } from "./groups";
import { getStableFileId } from "./model/stable-file-id";
import type { FeedSource } from "./stable-order";
import { parentResolver } from "./threads";
import { ReplyModal } from "./ui/reply-modal";
import { readViewOptions } from "./view-options";
import { EMPTY_VIEW_STATE, keepNotes, ViewState } from "./view-state";

// Obsidian needs a moment to index a new note and run the query again.
const REPLY_CHECK_MS = 1500;

export const FeedViewType = "bases-live-feed-view";

const noParent = (): TFile | null => null;

// BasesView has undocumented methods. Do not name members isGroupCollapsed,
// toggleGroupCollapsed, createGroupHeadingEl, onGroupCollapsedChange,
// createTransaction, updateProperty, createRenderer, getEphemeralState or
// onResize, or they silently replace Obsidian's own.
export class FeedView extends BasesView {
  type = FeedViewType;
  private readonly containerEl: HTMLElement;
  private readonly navigation = createRef<FeedNavigation>();
  // Obsidian reuses this instance for every Live Feed view of a base.
  private readonly viewStates = new Map<string, ViewState>();
  private latest: FeedSource = { groups: [], parentOf: noParent };
  private windowCount = 0;
  private root: Root | null = null;
  private shownName?: string;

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
      if (
        target.closest(
          ".bases-live-feed-entry-content, input, textarea, select",
        )
      )
        return;
      event.preventDefault();
      // A focused button scrolls out of the list and would take the focus along.
      this.focus();
      this.navigation.current?.move(event.key === "PageDown" ? 1 : -1);
    });
    // Timers, observers and listeners belong to the window they started in.
    this.register(
      this.containerEl.onWindowMigrated(() => {
        this.windowCount++;
        if (this.root) this.renderFeed();
      }),
    );
  }

  onunload(): void {
    const { root } = this;
    this.root = null;
    // React never removes its listener from the document. Through it, the last
    // two trees would stay in memory after the plugin is disabled.
    flushSync(() => root?.render(null));
    root?.unmount();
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
    const groups = readGroups(this.data, this.config.getSort().length > 0);
    this.latest = {
      groups,
      parentOf: this.options.enableThreads
        ? parentResolver(this.app)
        : noParent,
    };
    const state = keepNotes(
      this.viewState,
      () => new Set(groups.flatMap((g) => g.files.map(getStableFileId))),
    );
    this.viewStates.set(this.config.name, state);
    this.renderFeed();
  }

  private get options() {
    return readViewOptions((key) => this.config.get(key));
  }

  private get viewState() {
    return this.viewStates.get(this.config.name) ?? EMPTY_VIEW_STATE;
  }

  /** A new reply can fall outside the filter, so tell the user where it is. */
  private checkReply(reply: TFile) {
    const timer = window.setTimeout(() => {
      if (this.latest.groups.some((group) => group.files.includes(reply)))
        return;
      const message = createFragment((el) => {
        el.appendText("The reply does not match this view. ");
        el.createEl("a", {
          text: `Open ${reply.basename}`,
          href: "#",
        }).onclick = (event) => {
          event.preventDefault();
          void this.app.workspace.openLinkText(reply.path, "", true);
        };
      });
      new Notice(message, 10000);
    }, REPLY_CHECK_MS);
    this.register(() => window.clearTimeout(timer));
  }

  private renderFeed() {
    const { name } = this.config;
    if (this.shownName !== undefined && this.shownName !== name)
      this.scrollEl.scrollTop = 0;
    this.shownName = name;
    this.root ??= createRoot(this.containerEl);
    this.root.render(
      <StrictMode>
        <AppContext.Provider value={this.app}>
          <FeedReactView
            key={`${this.windowCount}:${name}`}
            ref={this.navigation}
            latest={this.latest}
            options={this.options}
            state={this.viewState}
            onStateChange={(state) => {
              this.viewStates.set(name, state);
              this.renderFeed();
            }}
            // Bases calls onDataUpdated() after it has stored the option.
            onModeChange={(mode) => this.config.set("displayMode", mode)}
            onReply={(root, repliedTo) =>
              new ReplyModal(this.app, root, repliedTo, (reply) =>
                this.checkReply(reply),
              ).open()
            }
            scrollElement={this.scrollEl}
          />
        </AppContext.Provider>
      </StrictMode>,
    );
  }
}
