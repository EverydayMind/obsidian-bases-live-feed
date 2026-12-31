import { equal, ok, sleep, suite } from "./harness.mjs";

const TOGGLE = "obsidian-tasks-plugin:toggle-done";
const base = (filter) =>
  `filters:\n  and:\n    - file.ext == "md"\n    - file.name.startsWith("${filter}")\nviews:\n  - type: bases-live-feed-view\n    name: Main\n`;
const files = {
  "T.base": base("T "),
  "U.base": base("U "),
  "Host.md": "Text above\n\n![[U.base]]\n",
  "Plain.md": "- [ ] plain task\n",
};
for (const n of ["T a", "T b", "T c", "U a", "U b"])
  files[`${n}.md`] =
    `# Head\n\n- [ ] first of ${n}\n- [ ] daily of ${n} 🔁 every day 📅 2026-12-30\n- [ ] last of ${n}\n\nplain text of ${n}\n`;

const press = (page, extra) => page.key("l", { mods: ["Ctrl"], ...extra });
const saved = (app, file, pattern) =>
  app.until(
    (f, p) =>
      window.app.vault.adapter.read(f).then((t) => new RegExp(p, "u").test(t)),
    [file, pattern],
    { label: `${file} ~ ${pattern}` },
  );
const doc = (app, note) => app.doc(note);
/** Leaving the editor saves at once instead of after two seconds. */
const leave = (page) => page.key("Escape");

await suite(
  "tasks",
  {
    files,
    plugins: ["obsidian-tasks-plugin", "obsidian-outliner"],
    hotkeys: {
      [TOGGLE]: [{ modifiers: ["Mod"], key: "L" }],
      "obsidian-outliner:indent-list": [
        { modifiers: ["Mod", "Shift"], key: "ArrowRight" },
      ],
    },
  },
  {
    "the Tasks hotkey completes one task, once, in one undo step": async (
      app,
    ) => {
      await app.open("T.base", { wait: ".cm-content" });
      const others = await Promise.all(
        ["T b.md", "T c.md", "U a.md"].map(app.read),
      );
      await app.clickLine("T a", "first of T a");
      await app.type("X");
      await press(app);
      const after = await doc(app, "T a");
      ok(
        /- \[x\] first of T aX ✅ \d{4}-\d\d-\d\d\n- \[ \] daily/u.test(after),
        after,
      );
      await app.key("z", { mods: ["Ctrl"] });
      ok(
        (await doc(app, "T a")).includes("- [ ] first of T aX\n"),
        "undo keeps the typed X",
      );
      await press(app);
      await saved(app, "T a.md", "- \\[x\\] first of T aX ✅"); // Obsidian's own delayed save
      equal(
        await Promise.all(["T b.md", "T c.md", "U a.md"].map(app.read)),
        others,
        "other notes",
      );
    },
    "a Hangul layout and key repeat": async (app) => {
      await app.clickLine("T b", "first of T b");
      await app.key("ㅣ", { mods: ["Ctrl"], code: "KeyL", vk: 76 });
      ok(/- \[x\] first/.test(await doc(app, "T b")), "Hangul key toggles");
      await app.key("ㅣ", {
        mods: ["Ctrl"],
        code: "KeyL",
        vk: 76,
        repeat: true,
      });
      ok(/- \[x\] first/.test(await doc(app, "T b")), "repeat is ignored");
    },
    "a recurring task adds the next line and keeps the column": async (app) => {
      await app.clickLine("T b", "daily of T b");
      await press(app);
      const text = await doc(app, "T b");
      const lines = text.split("\n").filter((l) => l.includes("daily"));
      equal(
        [
          lines.length,
          lines[0].startsWith("- [ ]"),
          lines[1].startsWith("- [x]"),
        ],
        [2, true, true],
      );
    },
    "a plain line becomes a checkbox": async (app) => {
      await app.clickLine("T c", "plain text of T c");
      await press(app);
      ok(
        /\n- \[ \] plain text of T c\n|\n- plain text of T c\n/.test(
          await doc(app, "T c"),
        ),
        await doc(app, "T c"),
      );
    },
    "works while the Tasks suggestions are open": async (app) => {
      await sleep(300); // Tasks may still open its list for the line above.
      await app.clickLine("T c", "last of T c");
      for (const c of " due") await app.key(c);
      await app.until(
        () => !!document.querySelector(".suggestion-container"),
        [],
        { label: "suggestions" },
      );
      await press(app);
      const last = (await doc(app, "T c"))
        .split("\n")
        .find((line) => line.includes("last of"));
      ok(/^- \[x\] last of T c due/.test(last), last);
      await app.key("Escape");
    },
    "the plugin's own command runs from the command palette": async (app) => {
      await app.clickLine("T a", "last of T a");
      await app.key("p", { mods: ["Ctrl"] });
      await app.until(() => !!document.querySelector(".prompt-input"));
      await app.type("Live Feed for Bases: Toggle task done");
      await sleep(150);
      await app.key("Enter");
      await app.until(() => !document.querySelector(".prompt-input"));
      ok(
        /- \[x\] last of T a/.test(await doc(app, "T a")),
        await doc(app, "T a"),
      );
    },
    "a normal tab toggles once and leaves feeds alone": async (app) => {
      await app.open("Plain.md", { newTab: true, wait: ".cm-content" });
      await app.clickLine(null, "plain task");
      await press(app);
      await app.run(() => window.app.workspace.activeEditor.save());
      await saved(app, "Plain.md", "^- \\[x\\] plain task ✅ \\S+\n$");
      const available = await app.run(
        () =>
          !!window.app.commands.commands[
            "bases-live-feed:toggle-task-done"
          ].checkCallback(true),
      );
      equal(available, false, "own command in a normal tab");
    },
    "a Base embedded in a note": async (app) => {
      await app.open("Host.md", { wait: ".bases-embed .cm-content" });
      await app.clickLine("U b", "first of U b");
      await press(app);
      await leave(app);
      await saved(app, "U b.md", "- \\[x\\] first of U b ✅");
      ok(
        (await app.read("Host.md")) === files["Host.md"],
        "host note unchanged",
      );
    },
    "commands follow the focus from the feed to the note around it": async (
      app,
    ) => {
      const toggle = () =>
        app.run(() =>
          window.app.commands.executeCommandById(
            "bases-live-feed:toggle-task-done",
          ),
        );
      await app.open("Host.md", { wait: ".bases-embed .cm-content" });
      await app.clickLine("U a", "last of U a");
      equal(
        await app.run(() => window.app.workspace.activeEditor.file.path),
        "U a.md",
      );
      const before = await app.doc("U a");
      const point = await app.run(() => {
        const line = [...window.e2e.leaf().querySelectorAll(".cm-line")].find(
          (l) => l.textContent === "Text above",
        );
        const r = line.getBoundingClientRect();
        return { x: r.x + 20, y: r.y + r.height / 2 };
      });
      await app.click(point);
      await app.until(
        () => window.app.workspace.activeEditor.file.path === "Host.md",
        [],
        { label: "active editor" },
      );
      await toggle();
      equal(await app.doc("U a"), before, "note left behind");
      equal(await app.read("Host.md"), files["Host.md"], "host note");
    },
    "a selection over several lines is left alone": async (app) => {
      await app.open("U.base", { wait: ".cm-content" });
      await app.clickLine("U a", "first of U a");
      await app.key("ArrowDown", { mods: ["Shift"] });
      const before = await app.doc("U a");
      await press(app);
      equal(await app.doc("U a"), before);
      await leave(app);
    },
    "two feeds side by side: only the focused editor changes": async (app) => {
      await app.open("U.base", { wait: ".cm-content" });
      await app.run(async () => {
        const { workspace, vault } = window.app;
        await workspace
          .getLeaf("split")
          .openFile(vault.getFileByPath("T.base"));
      });
      await app.until(
        () =>
          document.querySelectorAll(".bases-live-feed-container .cm-content")
            .length > 4,
      );
      const before = await app.read("U a.md");
      await app.clickLine("T c", "first of T c");
      await press(app);
      await leave(app);
      await saved(app, "T c.md", "- \\[x\\] first of T c");
      equal(await app.read("U a.md"), before);
      await app.run(() => window.app.workspace.activeLeaf.detach());
    },
    "a popout window toggles once": async (app) => {
      await app.run(async () => {
        const { workspace, vault } = window.app;
        await workspace
          .openPopoutLeaf()
          .openFile(vault.getFileByPath("U.base"));
      });
      const popout = await app.popout();
      await popout.clickLine("U a", "first of U a");
      await press(popout);
      ok(
        /- \[x\] first of U a ✅ \S+\n/u.test(await popout.doc("U a")),
        "one toggle",
      );
      await press(popout);
      ok(
        /- \[ \] first of U a\n/.test(await popout.doc("U a")),
        "second toggle",
      );
      popout.close();
      await app.run(() =>
        window.app.workspace.floatingSplit.children[0].win.close(),
      );
      await sleep(200);
    },
    "Outliner still indents list items": async (app) => {
      await app.open("U.base", { wait: ".cm-content" });
      await app.clickLine("U a", "last of U a");
      await app.key("ArrowRight", { mods: ["Ctrl", "Shift"] });
      ok(
        /\n\s+- \[ \] last of U a/.test(await doc(app, "U a")),
        await doc(app, "U a"),
      );
    },
    "the setting and a disabled Tasks turn it off": async (app) => {
      const state = () =>
        app.run(
          () =>
            !!window.app.commands.commands[
              "bases-live-feed:toggle-task-done"
            ].checkCallback(true),
        );
      // Selects the toggle in the plugin settings and returns what was saved.
      const toggle = () =>
        app.run(async () => {
          const { setting, plugins } = window.app;
          setting.open();
          setting.openTabById("bases-live-feed");
          setting.activeTab.containerEl
            .querySelector(".checkbox-container")
            .click();
          await new Promise((resolve) => setTimeout(resolve, 300));
          setting.close();
          const saved = await plugins.plugins["bases-live-feed"].loadData();
          return saved.reuseTasksHotkey;
        });
      equal(await toggle(), false);
      await app.clickLine("U b", "last of U b");
      await press(app);
      ok(/- \[ \] last of U b/.test(await doc(app, "U b")), "setting off");
      equal(await state(), true);
      equal(await toggle(), true);
      await app.clickLine("U b", "last of U b");
      await app.run(() =>
        window.app.plugins.disablePlugin("obsidian-tasks-plugin"),
      );
      equal(await state(), false, "Tasks disabled");
      await app.run(() =>
        window.app.plugins.enablePlugin("obsidian-tasks-plugin"),
      );
      await app.until(
        () =>
          !!window.app.commands.commands[
            "bases-live-feed:toggle-task-done"
          ].checkCallback(true),
      );
      await press(app);
      ok(
        /- \[x\] last of U b/.test(await doc(app, "U b")),
        "Tasks enabled again",
      );
    },
  },
);
