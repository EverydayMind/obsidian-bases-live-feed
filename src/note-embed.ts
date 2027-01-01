import { Prec, StateEffect } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { App, Component, MarkdownRenderer, TFile } from "obsidian";
import type { Departure } from "./caret-crossing";
import { CaretMove, moveInto, moveOutOf } from "./editor-caret";
import { OVERLAYS } from "./overlays";
import type { DisplayMode } from "./view-options";

// The editable Markdown embed is not in Obsidian's public typings.
// Keep the dependency local and check capabilities before using it.
interface MarkdownEmbed extends Component {
  editable: boolean;
  loadFile(): Promise<void>;
  showEditor(position?: { x: number; y: number }): void;
  showPreview(save?: boolean): void;
  getMode(): string;
  requestSave?: { run(): void };
  savePromise?: Promise<unknown> | null;
  editMode?: { cm: EditorView; sourceMode: boolean; toggleSource?(): void };
  /** True if the text was changed here and is not saved yet. */
  dirty?: boolean;
  /** What the editor shows, and what Obsidian believes the file contains. */
  text?: string;
  data?: string;
  loadContents?(data: string): void;
}

type EmbedCreator = (
  context: { app: App; containerEl: HTMLElement; displayMode: false },
  file: TFile,
  subpath: string,
) => MarkdownEmbed;

interface EmbedRegistry {
  getEmbedCreator?(file: TFile): EmbedCreator | null;
  embedByExtension?: { md?: EmbedCreator };
}

const renderedFiles = new WeakMap<Element, TFile>();

const feedEmbeds = new WeakSet<object>();
export const isFeedEmbed = (context: object) => feedEmbeds.has(context);

// A card can be recreated before its predecessor's text reaches the disk.
const pendingSaves = new WeakMap<TFile, Set<Promise<void>>>();

function trackSave(file: TFile, embed: MarkdownEmbed) {
  if (!embed.savePromise) return;
  const saves = pendingSaves.get(file) ?? new Set();
  pendingSaves.set(file, saves);
  const save = settled(embed);
  saves.add(save);
  void save.then(() => saves.delete(save));
}

async function settled(embed: MarkdownEmbed) {
  // Text saved during a write waits for that write. savePromise is briefly
  // empty between the two, so look again after the waiting save had its turn.
  while (embed.savePromise) {
    await embed.savePromise.catch(() => undefined);
    await new Promise((resolve) => window.setTimeout(resolve));
  }
}

export class NoteEmbed extends Component {
  /** True until open() has shown the note, or has failed to. */
  loading = true;
  private disposed = false;
  private ready = false;
  private embed?: MarkdownEmbed;
  private notice?: HTMLElement;

  constructor(
    private readonly app: App,
    private readonly file: TFile,
    private readonly host: HTMLElement,
    private mode: DisplayMode,
    /** Returns true if the caret goes to another note. */
    private readonly onLeave: (departure: Departure) => boolean,
  ) {
    super();
  }

  async open(placeholder: HTMLElement): Promise<void> {
    await this.show(placeholder);
    this.loading = false;
  }

  private async show(placeholder: HTMLElement): Promise<void> {
    // A note may itself embed a Base that includes the same note. Keep
    // its title link in that nested feed, without mounting an editor loop.
    for (
      let parent = this.host.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (renderedFiles.get(parent) === this.file) {
        placeholder.remove();
        return;
      }
    }
    renderedFiles.set(this.host, this.file);
    for (let saves; (saves = pendingSaves.get(this.file))?.size; ) {
      await Promise.all(saves);
    }
    if (this.disposed) return;
    const container = this.host.createDiv({ cls: "bases-live-feed-embed" });
    try {
      const registry = (this.app as App & { embedRegistry?: EmbedRegistry })
        .embedRegistry;
      const create =
        registry?.getEmbedCreator?.(this.file) ??
        registry?.embedByExtension?.md;
      const embed = create?.(
        { app: this.app, containerEl: container, displayMode: false },
        this.file,
        "",
      );
      if (
        embed &&
        typeof embed.loadFile === "function" &&
        typeof embed.showEditor === "function" &&
        typeof embed.showPreview === "function" &&
        typeof embed.getMode === "function"
      ) {
        embed.editable = true;
        this.embed = embed;
        feedEmbeds.add(embed);
        this.addChild(embed);
        await embed.loadFile();
        if (this.disposed) return;
        // The mode may have changed while the file was loading.
        if (this.mode === "live") this.createEditor(embed);
        this.ready = true;
        this.attachListeners();
        placeholder.remove();
        return;
      }
    } catch (error) {
      if (this.disposed) return;
      if (this.embed) {
        feedEmbeds.delete(this.embed);
        this.removeChild(this.embed);
      }
      this.embed = undefined;
      console.warn("Live Feed could not open the embedded editor", error);
    }

    container.remove();
    await this.showFallback(placeholder);
  }

  /**
   * Reading view is applied at once. Returns true if an editor is needed, so
   * the caller can schedule showEditor() without creating many in one frame.
   */
  setMode(mode: DisplayMode): boolean {
    this.mode = mode;
    this.notice?.toggle(mode === "live");
    // open() applies the latest mode when the file has loaded.
    if (!this.embed || !this.ready) return false;
    const editing = this.embed.getMode() !== "preview";
    if (mode === "live") return !editing;
    if (editing) this.showPreview(this.embed);
    return false;
  }

  /** Renders the text of the editor, saving it only if it was changed here. */
  private showPreview(embed: MarkdownEmbed) {
    embed.showPreview(embed.dirty !== false);
    trackSave(this.file, embed);
  }

  showEditor(position?: { x: number; y: number }) {
    const { embed } = this;
    if (!embed || this.disposed || this.mode !== "live") return;
    if (embed.getMode() !== "preview") return;
    try {
      this.createEditor(embed, position);
    } catch (error) {
      console.warn("Live Feed could not open the embedded editor", error);
      this.showPreview(embed);
    }
  }

  /** The editor on screen, if there is one. */
  private get editor() {
    const { embed } = this;
    if (!embed || !this.ready || embed.getMode() === "preview") return null;
    return embed.editMode?.cm ?? null;
  }

  /** The header bar, which covers the top of the feed. */
  private get bar() {
    return this.host
      .closest(".bases-live-feed-container")
      ?.querySelector<HTMLElement>(".bases-live-feed-sticky-header");
  }

  /** Moves the caret here from another note. */
  enter(move: CaretMove): boolean {
    this.showEditor();
    const { editor, bar } = this;
    if (!editor || !bar) return false;
    moveInto(editor, move, bar);
    return true;
  }

  private leave(event: KeyboardEvent) {
    const { editor } = this;
    const move = editor && moveOutOf(editor, event);
    if (!move) return;
    const { doc, selection } = editor.state;
    const { activeElement } = this.host.doc;
    const isCurrent = () =>
      !this.disposed &&
      this.host.doc.activeElement === activeElement &&
      editor.state.doc === doc &&
      editor.state.selection.eq(selection);
    if (!this.onLeave({ ...move, isCurrent })) return;
    event.preventDefault();
    // At the end of a table, Obsidian would add a line to the note.
    event.stopPropagation();
  }

  private createEditor(
    embed: MarkdownEmbed,
    position?: { x: number; y: number },
  ) {
    // showEditor normally focuses the editor. Preloading another row must
    // leave the active caret, selection and scroll position untouched.
    this.host.inert = !position;
    try {
      embed.showEditor(position);
      this.configureEditor(embed);
    } finally {
      this.host.inert = false;
    }
  }

  private attachListeners() {
    this.registerDomEvent(
      this.host,
      "keydown",
      (event) => this.leave(event),
      true,
    );
    this.registerDomEvent(this.host, "focusout", (event) => {
      const next = event.relatedTarget as Element | null;
      if (this.host.contains(next)) return;
      this.flush();
      // Obsidian keeps an embed as the active editor when focus moves to the
      // note around it. Commands would then change the wrong note.
      if (next && !next.closest(OVERLAYS))
        (
          this.app.workspace as { unsetActiveEditor?(embed: unknown): void }
        ).unsetActiveEditor?.(this.embed);
    });
    // Another tab can take back an edit before it is saved. Obsidian overlooks
    // that here, because the text then equals what this embed has on file.
    this.registerEvent(
      this.app.workspace.on("quick-preview", (file, data) => {
        const { embed } = this;
        if (file !== this.file || !embed || embed.dirty !== false) return;
        if (data === embed.data && data !== embed.text)
          embed.loadContents?.(data);
      }),
    );
    // A command can switch Obsidian embeds back to reading view.
    this.registerDomEvent(this.host, "click", (event) => {
      if (event.defaultPrevented) return;
      if (
        (event.target as Element).closest(
          "a, button, input, .metadata-container",
        )
      )
        return;
      this.showEditor({ x: event.clientX, y: event.clientY });
    });
  }

  private configureEditor(embed: MarkdownEmbed) {
    const mode = embed.editMode;
    if (!mode?.cm) throw new Error("Live Preview editor unavailable");
    if (mode.sourceMode) mode.toggleSource?.();

    mode.cm.dispatch({
      effects: StateEffect.appendConfig.of([
        // Prevent preloaded editors above the viewport scrolling to their caret.
        EditorView.scrollHandler.of((view) => !view.hasFocus),
        // The header bar of the feed covers the top of the viewport.
        EditorView.scrollMargins.of(() => ({ top: this.bar?.offsetHeight })),
        // Escape should return to feed navigation without replacing the editor
        // with a differently sized reading view in the middle of a long note.
        Prec.high(
          keymap.of([
            {
              key: "Escape",
              run: (view) => {
                const feed = this.host.closest<HTMLElement>(
                  ".bases-live-feed-container",
                );
                if (view.composing || !feed) return false;
                feed.focus({ preventScroll: true });
                return true;
              },
            },
          ]),
        ),
      ]),
    });
  }

  private flush() {
    // Run only a pending native save. Obsidian owns file updates, undo
    // history, and synchronization with other views of this note.
    if (!this.embed) return;
    this.embed.requestSave?.run?.();
    trackSave(this.file, this.embed);
  }

  onunload() {
    this.disposed = true;
    renderedFiles.delete(this.host);
    if (!this.embed) return;
    feedEmbeds.delete(this.embed);
    // Unloading the embed, a child of this component, has started its save.
    trackSave(this.file, this.embed);
  }

  private async showFallback(placeholder: HTMLElement) {
    try {
      const content = await this.app.vault.cachedRead(this.file);
      if (this.disposed) return;
      this.notice = this.host.createDiv({
        cls: "bases-live-feed-preview-notice",
        text: "Inline editing unavailable. Select the title to edit this note.",
      });
      this.notice.toggle(this.mode === "live");
      const preview = this.host.createDiv({ cls: "markdown-rendered" });
      await MarkdownRenderer.render(
        this.app,
        content,
        preview,
        this.file.path,
        this,
      );
    } catch (error) {
      if (this.disposed) return;
      console.error("Live Feed could not display the note", error);
      this.host.createDiv({
        cls: "bases-live-feed-error",
        text: "Could not display this note. Select its title to open it.",
      });
    } finally {
      placeholder.remove();
    }
  }
}
