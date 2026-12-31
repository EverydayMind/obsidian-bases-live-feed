import { Prec, StateEffect } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { App, Component, MarkdownRenderer, TFile } from "obsidian";

// The editable Markdown embed is not in Obsidian's public typings.
// Keep the dependency local and check capabilities before using it.
interface MarkdownEmbed extends Component {
  editable: boolean;
  loadFile(): Promise<void>;
  showEditor(position?: { x: number; y: number }): void;
  getMode(): string;
  requestSave?: { run(): void };
  editMode?: { cm: EditorView; sourceMode: boolean; toggleSource?(): void };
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

export class NoteEmbed extends Component {
  private disposed = false;
  private embed?: MarkdownEmbed;

  constructor(
    private readonly app: App,
    private readonly file: TFile,
    private readonly host: HTMLElement,
  ) {
    super();
  }

  async open(placeholder: HTMLElement): Promise<void> {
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
        typeof embed.getMode === "function"
      ) {
        embed.editable = true;
        this.embed = embed;
        this.addChild(embed);
        await embed.loadFile();
        if (this.disposed) return;
        this.openEditor(embed);
        placeholder.remove();
        return;
      }
    } catch (error) {
      if (this.disposed) return;
      if (this.embed) this.removeChild(this.embed);
      this.embed = undefined;
      console.warn("Live Feed could not open the embedded editor", error);
    }

    container.remove();
    await this.showFallback(placeholder);
  }

  private openEditor(embed: MarkdownEmbed) {
    // showEditor normally focuses the editor. Preloading another row must
    // leave the active caret, selection and scroll position untouched.
    this.host.inert = true;
    try {
      embed.showEditor();
      this.configureEditor(embed);
    } finally {
      this.host.inert = false;
    }

    this.registerDomEvent(this.host, "focusout", (event) => {
      if (!this.host.contains(event.relatedTarget as Node | null)) {
        this.flush();
      }
    });
    // A command can switch Obsidian embeds back to reading view.
    this.registerDomEvent(this.host, "click", (event) => {
      if (embed.getMode() !== "preview" || event.defaultPrevented) return;
      if (
        (event.target as Element).closest(
          "a, button, input, .metadata-container",
        )
      )
        return;
      embed.showEditor({ x: event.clientX, y: event.clientY });
      this.configureEditor(embed);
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
    this.embed?.requestSave?.run?.();
  }

  onunload() {
    this.disposed = true;
    renderedFiles.delete(this.host);
    this.flush();
  }

  private async showFallback(placeholder: HTMLElement) {
    try {
      const content = await this.app.vault.cachedRead(this.file);
      if (this.disposed) return;
      this.host.createDiv({
        cls: "bases-live-feed-preview-notice",
        text: "Inline editing unavailable. Select the title to edit this note.",
      });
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
