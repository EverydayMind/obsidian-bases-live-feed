import {
  App,
  Modal,
  normalizePath,
  Notice,
  Setting,
  stringifyYaml,
  TextAreaComponent,
  TFile,
  TFolder,
} from "obsidian";
import {
  candidateNames,
  hasUnlinkableChars,
  replyBaseName,
  replyContent,
  sanitizeBaseName,
} from "../model/reply";
import { PARENT_PROPERTY } from "../threads";

const MAX_NAME_ATTEMPTS = 50;

// One at a time: two replies must not both find the same name free.
let lastCreation: Promise<unknown> = Promise.resolve();

// Escape and a click beside the dialog close it without asking.
const drafts = new WeakMap<TFile, string>();

interface ReplyInput {
  folder: string;
  name: string;
  body: string;
}

/** Creates the reply as one new note. Existing notes are never changed. */
async function createReply(
  { vault, metadataCache }: App,
  parent: TFile,
  { folder, name, body }: ReplyInput,
): Promise<TFile> {
  const folderPath = normalizePath(folder.trim() || "/");
  if (!(vault.getAbstractFileByPath(folderPath) instanceof TFolder))
    throw new Error(`The folder “${folder.trim()}” does not exist.`);
  const base = sanitizeBaseName(name);
  if (!base) throw new Error("Enter a file name.");

  for (const candidate of candidateNames(base, MAX_NAME_ATTEMPTS)) {
    // The link to the original could lead to a reply with the same name.
    if (candidate.toLowerCase() === parent.basename.toLowerCase()) continue;
    const path = normalizePath(`${folderPath}/${candidate}.md`);
    // Ignores case where the file system does.
    if (await vault.adapter.exists(path)) continue;
    const link = metadataCache.fileToLinktext(parent, path, true);
    const properties = stringifyYaml({ [PARENT_PROPERTY]: `[[${link}]]` });
    try {
      return await vault.create(path, replyContent(properties, body));
    } catch (error) {
      // Try the next name only if this one was taken in the meantime.
      if (!(await vault.adapter.exists(path))) throw error;
    }
  }
  throw new Error("Notes with this name already exist. Enter another name.");
}

export class ReplyModal extends Modal {
  private readonly input: ReplyInput;
  private keepDraft = true;

  constructor(
    app: App,
    /** The note the reply is linked to: always the top note of the thread. */
    private readonly parent: TFile,
    private readonly repliedTo: TFile,
    private readonly onCreated: (reply: TFile) => void,
  ) {
    super(app);
    this.input = {
      folder: parent.parent?.path ?? "/",
      name: replyBaseName(parent.basename, new Date()),
      body: drafts.get(repliedTo) ?? "",
    };
  }

  onOpen() {
    const { contentEl, input, parent, repliedTo } = this;
    this.setTitle(`Reply to ${repliedTo.basename}`);
    contentEl.addClass("bases-live-feed-reply");

    if (hasUnlinkableChars(parent.path)) {
      contentEl.createEl("p", {
        text: `Obsidian cannot link to “${parent.path}” because its path contains #, ^, |, [ or ]. Rename it to add replies.`,
      });
      return;
    }
    if (parent !== repliedTo) {
      contentEl.createEl("p", {
        cls: "setting-item-description",
        text: `Threads have one level. This reply will be linked to the original note, “${parent.basename}”.`,
      });
    }

    const body = new TextAreaComponent(contentEl)
      .setPlaceholder("Write a reply")
      .setValue(input.body)
      .onChange((value) => (input.body = value));
    body.inputEl.setAttribute("aria-label", "Reply");
    const addField = (label: string, field: "name" | "folder") =>
      new Setting(contentEl).setName(label).addText((text) => {
        text.setValue(input[field]).onChange((value) => (input[field] = value));
        text.inputEl.setAttribute("aria-label", label);
        text.inputEl.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" || event.isComposing) return;
          event.preventDefault();
          void submit();
        });
      });
    addField("File name", "name");
    addField("Folder", "folder");
    const error = contentEl.createEl("p", {
      cls: "bases-live-feed-error",
      attr: { role: "alert" },
    });
    error.hide();

    const submit = async () => {
      if (contentEl.inert) return;
      // Text typed from here on would not be in the note.
      contentEl.inert = true;
      error.hide();
      const creation = lastCreation.then(() =>
        createReply(this.app, parent, input),
      );
      lastCreation = creation.catch(() => undefined);
      try {
        const reply = await creation;
        this.keepDraft = false;
        this.close();
        // The dialog may have been closed, and the draft kept, meanwhile.
        drafts.delete(repliedTo);
        this.onCreated(reply);
      } catch (reason) {
        const message =
          reason instanceof Error ? reason.message : String(reason);
        if (!contentEl.isConnected) new Notice(message);
        contentEl.inert = false;
        error.setText(message);
        error.show();
        body.inputEl.focus();
      }
    };
    new Setting(contentEl)
      .addButton((button) =>
        button.setButtonText("Cancel").onClick(() => {
          this.keepDraft = false;
          this.close();
        }),
      )
      .addButton((button) =>
        button.setButtonText("Create").setCta().onClick(submit),
      );
    body.inputEl.focus();
  }

  onClose() {
    if (this.keepDraft && this.input.body)
      drafts.set(this.repliedTo, this.input.body);
    else drafts.delete(this.repliedTo);
    this.contentEl.empty();
  }
}
