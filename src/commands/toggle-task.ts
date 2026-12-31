import { App, Editor, MarkdownFileInfo, Plugin } from "obsidian";
import { winningCommandId } from "../integrations/hotkeys";
import { planLineEdit } from "../integrations/tasks-transform";
import { isFeedEmbed } from "../note-embed";

const TASKS_TOGGLE = "obsidian-tasks-plugin:toggle-done";

interface TasksApi {
  executeToggleTaskDoneCommand?(line: string, path: string): string;
}
interface PrivateApp {
  plugins?: { plugins?: Record<string, { apiV1?: TasksApi } | undefined> };
  commands?: {
    commands?: Record<
      string,
      { checkCallback?(checking: boolean): unknown } | undefined
    >;
  };
}

/** Toggles the task on the caret line of a note that is edited in a feed. */
function toggleTaskDone(
  app: App,
  checking: boolean,
  editor: Editor,
  context: MarkdownFileInfo,
): boolean {
  if (!isFeedEmbed(context) || !context.file) return false;
  // Look the API up every time: Tasks can be disabled or updated meanwhile.
  const api = (app as unknown as PrivateApp).plugins?.plugins?.[
    "obsidian-tasks-plugin"
  ]?.apiV1;
  if (typeof api?.executeToggleTaskDoneCommand !== "function") return false;
  const selections = editor.listSelections();
  if (
    selections.length !== 1 ||
    selections[0].anchor.line !== selections[0].head.line
  )
    return false;
  if (checking) return true;

  const cursor = editor.getCursor();
  const before = editor.getLine(cursor.line);
  const after = api.executeToggleTaskDoneCommand(before, context.file.path);
  const edit = planLineEdit(
    before,
    after,
    cursor,
    cursor.line === editor.lastLine(),
  );
  if (edit) {
    editor.transaction(
      {
        changes: [{ from: edit.from, to: edit.to, text: edit.text }],
        selection: { from: edit.cursor },
      },
      // Without an origin, undo would merge this with recent typing.
      "input.toggle-task",
    );
  }
  return true;
}

export function registerToggleTask(
  plugin: Plugin,
  reuseTasksHotkey: () => boolean,
) {
  const { app } = plugin;
  plugin.addCommand({
    id: "toggle-task-done",
    name: "Toggle task done",
    icon: "check-in-circle",
    editorCheckCallback: (checking, editor, context) =>
      toggleTaskDone(app, checking, editor, context),
  });

  // Obsidian handles hotkeys on window (capture) and stops propagation, so
  // only another listener on the same window still sees the event.
  const onKeydown = (event: KeyboardEvent) => {
    if (!event.defaultPrevented || event.isComposing || event.repeat) return;
    if (!reuseTasksHotkey() || winningCommandId(app, event) !== TASKS_TOGGLE)
      return;
    // Act only if Tasks declined. In a normal tab it has already toggled.
    const tasks = (app as unknown as PrivateApp).commands?.commands?.[
      TASKS_TOGGLE
    ];
    if (tasks?.checkCallback?.(true) !== false) return;
    const context = app.workspace.activeEditor;
    if (context?.editor?.hasFocus())
      toggleTaskDone(app, false, context.editor, context);
  };
  // This also covers popout windows: Obsidian relays their key events to the
  // main window. A listener there as well would toggle the task back.
  plugin.registerDomEvent(window, "keydown", onKeydown, { capture: true });
}
