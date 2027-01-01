import { equal, ok, sleep, suite } from "./harness.mjs";

const base = (prefix, extra = "") =>
  `filters:\n  and:\n    - file.ext == "md"\n    - file.name.startsWith("${prefix} ")\nviews:\n  - type: bases-live-feed-view\n    name: Main\n${extra}`;
const TABLE = "| a   | b   |\n| --- | --- |\n| c   | d   |";
const LONG = "word ".repeat(120).trim();
const files = {
  "A.base": base("A"),
  "A 1.md": "first of one\nlast of one",
  "A 2.md": "---\nkind: x\n---\nbody of two\nend",
  "A 3.md": LONG,
  "A 4.md": "",
  "A 5.md": "---\nkind: only properties\n---\n",
  "A 6.md": "the last note\n\nis here",
  "T.base": base("T"),
  "T 1.md": "above",
  "T 2.md": TABLE,
  "T 3.md": `> [!note] Title\n> text\n\n${TABLE}\n`,
  "T 4.md": "below",
  "G.base": base(
    "G",
    "    groupBy:\n      property: kind\n      direction: ASC\n",
  ),
  "P.base": base("P", "    showProperties: true\n"),
  "P 1.md": "---\nkind: a\n---\none",
  "P 2.md": "---\nkind: b\n---\ntwo",
  "W.base": base("W"),
  "C.base": base("C"),
  "C 1.md": "a line that is long enough",
  "C 2.md": "",
  "C 3.md": LONG,
  "C 4.md": LONG.replaceAll("word", "other"),
  "S.base": base("S"),
  "S 1.md": `${"filler\n".repeat(58)}end`,
  "S 2.md": `${TABLE}${"\n| e   | f   |".repeat(40)}`,
  "S 3.md": `start\n${"filler\n".repeat(58)}`,
  "M.base": base(
    "M",
    "    sort:\n      - property: file.mtime\n        direction: DESC\n",
  ),
  "M 1.md": "m one",
  "M 2.md": "m two",
  "M 3.md": "m three",
  "L.base": base("L"),
  "L 1.md": "before\n",
  "L 2.md": "![[L.base]]",
  "L 3.md": "after\n",
};
for (let i = 1; i <= 90; i++)
  files[`G ${String(i).padStart(2, "0")}.md`] =
    `---\nkind: ${i <= 2 ? "a" : i <= 60 ? "b" : "c"}\n---\ntext ${i}`;
for (let i = 1; i <= 40; i++)
  files[`W ${String(i).padStart(2, "0")}.md`] =
    `${i % 7 ? "" : "---\nkind: x\n---\n"}start ${i}\n${"filler\n".repeat((i * 5) % 23)}end ${i}`;

/** Note, line and column of the caret, and where it is on the screen. */
const caret = (app) =>
  app.run(() => {
    const active = document.activeElement;
    const row = active?.closest(".bases-live-feed-list-item");
    const note = row?.querySelector(
      ".bases-live-feed-entry-title",
    )?.textContent;
    if (!note || !active.closest(".cm-content")) return { note: null };
    const { state } = window.e2e.view(note);
    const { head, empty } = state.selection.main;
    const line = state.doc.lineAt(head);
    return {
      note,
      line: line.number,
      column: head - line.from,
      empty,
      x: window.e2e.view(note).coordsAtPos(head)?.left,
      cell: active.closest("td, th") && active.textContent.trim(),
    };
  });
const at = async (app, note, line, column) => {
  const now = await caret(app);
  equal([now.note, now.line, now.column], [note, line, column], "caret");
};
const put = async (app, note, line, column) => {
  await app.until((note) => !!window.e2e.view(note), [note], { label: note });
  await app.run(
    (note, line, column) => {
      const view = window.e2e.view(note);
      view.focus();
      const { from, to } = view.state.doc.line(line);
      view.dispatch({
        selection: { anchor: Math.min(from + column, to) },
        scrollIntoView: true,
      });
    },
    note,
    line,
    column,
  );
  await app.until((note) => window.e2e.focused(note), [note]);
};
const inNote = (app, note) =>
  app.until((note) => window.e2e.focused(note), [note], {
    label: `caret in ${note}`,
  });
const open = async (app, base, count) => {
  await app.open(base, { wait: ".cm-line" });
  await app.until(
    (count) =>
      window.e2e.leaf().querySelectorAll(".bases-live-feed-embed .cm-content")
        .length >= count &&
      !window.e2e.leaf().querySelector(".bases-live-feed-loading-placeholder"),
    [count],
    { label: `${base} loaded` },
  );
};

await suite(
  "arrows",
  { files, plugins: ["obsidian-tasks-plugin"] },
  {
    "up and down cross the edge of a note and keep the column": async (app) => {
      await open(app, "A.base", 4);
      await put(app, "A 1", 1, 4);
      const { x } = await caret(app);
      await app.key("ArrowDown");
      equal((await caret(app)).line, 2, "stays in the note first");
      await app.key("ArrowDown");
      let now = await caret(app);
      equal([now.note, now.line], ["A 2", 4], "text below the properties");
      ok(Math.abs(now.x - x) < 8, `${now.x} px instead of ${x}`);
      await app.key("ArrowDown");
      equal((await caret(app)).line, 5, "last line of A 2");
      await app.key("ArrowUp");
      await app.key("ArrowUp");
      now = await caret(app);
      equal([now.note, now.line], ["A 1", 2], "back");
      ok(Math.abs(now.x - x) < 8, `${now.x} px instead of ${x}`);
    },
    "text goes to the note with the caret, and is saved": async (app) => {
      await put(app, "A 1", 2, 99);
      await app.type(" typed");
      await app.key("ArrowDown");
      await app.type("X");
      await inNote(app, "A 2");
      await sleep(2500);
      equal(await app.read("A 1.md"), files["A 1.md"] + " typed", "A 1");
      equal(
        (await app.read("A 2.md")).replace("X", ""),
        files["A 2.md"],
        "A 2",
      );
      equal(
        await app.run(() => window.app.workspace.activeEditor.file.name),
        "A 2.md",
        "active file",
      );
    },
    "a wrapped line is left only from its outer rows": async (app) => {
      await put(app, "A 2", 5, 0);
      await app.key("ArrowDown");
      await at(app, "A 3", 1, 0);
      const columns = [];
      for (let i = 0; i < 40 && (await caret(app)).note === "A 3"; i++) {
        columns.push((await caret(app)).column);
        await app.key("ArrowDown");
      }
      ok(columns.length > 2, `${columns.length} rows`);
      equal((await caret(app)).note, "A 4", "next note");
      await app.key("ArrowUp");
      const back = await caret(app);
      equal([back.note, back.column], ["A 3", columns.at(-1)], "last row");
    },
    "empty notes and notes with only properties work, the ends stay": async (
      app,
    ) => {
      await put(app, "A 4", 1, 0);
      await app.key("ArrowDown");
      equal((await caret(app)).note, "A 5", "only properties");
      await app.key("ArrowDown");
      await at(app, "A 6", 1, 0);
      await put(app, "A 6", 3, 2);
      await app.key("ArrowDown");
      await at(app, "A 6", 3, 7);
      await put(app, "A 5", 4, 0);
      await app.key("ArrowUp");
      await at(app, "A 4", 1, 0);
      await put(app, "A 1", 1, 3);
      await app.key("ArrowUp");
      await at(app, "A 1", 1, 0);
    },
    "a selection, a modifier or a composition keeps the caret": async (app) => {
      await put(app, "A 6", 1, 4);
      await app.key("ArrowUp", { mods: ["Shift"] });
      let now = await caret(app);
      equal([now.note, now.empty], ["A 6", false], "shift selects");
      await app.key("ArrowUp");
      equal((await caret(app)).note, "A 6", "selection");
      await put(app, "A 6", 1, 4);
      await app.key("ArrowUp", { mods: ["Ctrl"] });
      equal((await caret(app)).note, "A 6", "ctrl");
      await put(app, "A 1", 2, 99);
      await app.compose("하");
      await app.key("ArrowDown");
      now = await caret(app);
      equal(now.note, "A 1", "composition");
      await app.type("한");
      ok((await app.doc("A 1")).endsWith("한"), "composed text");
      await app.key("ArrowDown");
      equal((await caret(app)).note, "A 2", "after the composition");
    },
    "an open suggestion list keeps the arrow keys": async (app) => {
      await put(app, "A 6", 3, 99);
      await app.type(" [");
      await app.type("[");
      await app.until(
        () => document.querySelectorAll(".suggestion-item").length > 2,
      );
      const selected = () =>
        app.run(() =>
          [...document.querySelectorAll(".suggestion-item")].findIndex((item) =>
            item.classList.contains("is-selected"),
          ),
        );
      const before = await selected();
      await app.key("ArrowDown");
      equal(await selected(), before + 1, "selected item");
      equal((await caret(app)).note, "A 6", "caret");
      await app.key("Escape");
      await app.until(() => !document.querySelector(".suggestion-container"));
    },
    "the column survives an empty note and a wrapped row": async (app) => {
      await open(app, "C.base", 4);
      await put(app, "C 1", 1, 14);
      const { x } = await caret(app);
      await app.key("ArrowDown");
      equal((await caret(app)).note, "C 2", "empty note");
      await app.key("ArrowDown");
      const long = await caret(app);
      equal(long.note, "C 3", "long note");
      ok(Math.abs(long.x - x) < 25, `${long.x} px instead of ${x}`);
      // From the far right, the position is where the first row wraps.
      await app.key("End");
      while ((await caret(app)).note === "C 3") await app.key("ArrowDown");
      const row = () =>
        app.run(() => {
          const view = document.activeElement.cmTile.view;
          const { head, assoc } = view.state.selection.main;
          const { top } = view.coordsAtPos(head, assoc || 1);
          return Math.round((top - view.coordsAtPos(0).top) / 24);
        });
      equal([(await caret(app)).note, await row()], ["C 4", 0], "first row");
      await app.key("ArrowDown");
      equal([(await caret(app)).note, await row()], ["C 4", 1], "second row");
    },
    "tables and callouts are crossed without adding lines": async (app) => {
      await open(app, "T.base", 4);
      await put(app, "T 1", 1, 0);
      // The second press comes before Obsidian has focused a cell.
      await app.key("ArrowDown");
      await app.key("ArrowDown", { repeat: true });
      await sleep(200);
      equal((await caret(app)).note, "T 2", "the table is not skipped");
      await put(app, "T 1", 1, 0);
      const path = [];
      for (let i = 0; i < 14 && path.at(-1) !== "T 4"; i++) {
        await app.key("ArrowDown");
        await sleep(120);
        const now = await caret(app);
        path.push(now.cell ? `${now.note} ${now.cell}` : now.note);
      }
      equal(path.slice(0, 2), ["T 2 a", "T 2 c"], "down through the table");
      equal(path.at(-1), "T 4", "arrives below");
      ok(path.includes("T 3 a"), `${path}`);
      const up = [];
      for (let i = 0; i < 14 && up.at(-1) !== "T 1"; i++) {
        await app.key("ArrowUp");
        await sleep(120);
        const now = await caret(app);
        up.push(now.cell ? `${now.note} ${now.cell}` : now.note);
      }
      ok(up.at(-1) === "T 1" && up.includes("T 2 a"), `${up}`);
      await sleep(2200);
      for (const note of ["T 1.md", "T 2.md", "T 3.md", "T 4.md"])
        equal(await app.read(note), files[note], note);
      return path.length + up.length;
    },
    "a table that is out of sight scrolls into view": async (app) => {
      await open(app, "S.base", 1);
      const sight = () =>
        app.run(() => {
          const leaf = window.e2e.leaf();
          const cell = document.activeElement.closest("td, th");
          if (!cell) return null;
          const { top, bottom } = cell.getBoundingClientRect();
          const bar = leaf.querySelector(".bases-live-feed-sticky-header");
          const view = leaf.querySelector(".bases-view");
          return [
            top - bar.getBoundingClientRect().bottom,
            view.getBoundingClientRect().bottom - bottom,
          ];
        });
      const inSight = async (where) => {
        await app.until(() => !!document.activeElement.closest("td, th"));
        await sleep(200);
        const px = await sight();
        ok(
          px?.every((room) => room > -1),
          `${where}: ${px}`,
        );
      };
      await put(app, "S 1", 59, 0);
      await app.key("ArrowDown");
      // Too fast for Obsidian, which has not focused the table yet.
      await app.key("ArrowDown", { repeat: true });
      await inSight("down");
      equal((await caret(app)).note, "S 2", "not skipped");
      await put(app, "S 3", 1, 0);
      await app.run(() => {
        const view = window.e2e.leaf().querySelector(".bases-view");
        const row = window.e2e.scope("S 3");
        view.scrollTop = row.offsetTop;
      });
      await sleep(300);
      await app.key("ArrowUp");
      await inSight("up");
    },
    "Vim key bindings do not get in the way": async (app) => {
      const vim = (on) =>
        app.run((on) => {
          window.app.vault.setConfig("vimMode", on);
          window.app.workspace.updateOptions();
        }, on);
      await vim(true);
      try {
        await open(app, "A.base", 4);
        await put(app, "A 1", 2, 3);
        await app.until(() => !!document.querySelector(".cm-fat-cursor"));
        await app.key("ArrowDown");
        equal((await caret(app)).note, "A 2", "normal mode");
        await app.key("ArrowUp");
        equal((await caret(app)).note, "A 1", "and back");
      } finally {
        await vim(false);
      }
    },
    "it works in a popout window": async (app) => {
      await app.run(async () => {
        const { workspace, vault } = window.app;
        await workspace
          .openPopoutLeaf()
          .openFile(vault.getFileByPath("T.base"));
      });
      const popout = await app.popout();
      const where = () =>
        popout.run(() => {
          const row = document.activeElement?.closest(
            ".bases-live-feed-list-item",
          );
          return [
            row?.querySelector(".bases-live-feed-entry-title")?.textContent,
            !!document.activeElement?.closest("td, th"),
          ];
        });
      const is = async (note, cell) => {
        await sleep(150);
        equal(await where(), [note, cell], "popout");
      };
      await popout.clickLine("T 1", "above");
      await popout.key("ArrowDown");
      await is("T 2", true);
      await popout.key("ArrowUp");
      await is("T 1", false);
      popout.close();
      await app.run(() =>
        window.app.workspace.floatingSplit.children[0].win.close(),
      );
      await sleep(200);
    },
    "groups and collapsed notes are skipped, also far away": async (app) => {
      await open(app, "G.base", 2);
      const collapse = (notes) =>
        app.run(async (notes) => {
          for (const note of notes) {
            const row = window.e2e.scope(note);
            if (!row) throw new Error(`${note} is not in the list`);
            row.querySelector(".bases-live-feed-toggle").click();
            while (window.e2e.scope(note)?.querySelector(".cm-content"))
              await new Promise(requestAnimationFrame);
            window.e2e.scope(note)?.scrollIntoView({ block: "start" });
            for (let i = 0; i < 3; i++)
              await new Promise(requestAnimationFrame);
          }
        }, notes);
      const names = (from, to) =>
        Array.from(
          { length: to - from + 1 },
          (_, i) => `G ${String(from + i).padStart(2, "0")}`,
        );
      await collapse(["G 02"]);
      await put(app, "G 01", 4, 3);
      await app.key("ArrowDown");
      await inNote(app, "G 03");
      await app.key("ArrowUp");
      await inNote(app, "G 01");
      // More notes than the list creates.
      await collapse(names(3, 40));
      await app.run(
        () =>
          void (window.e2e.leaf().querySelector(".bases-view").scrollTop = 0),
      );
      await app.until(() => !window.e2e.scope("G 41"), [], {
        label: "G 41 is not in the list",
      });
      await put(app, "G 01", 4, 3);
      await app.key("ArrowDown");
      await app.key("ArrowDown", { repeat: true });
      await inNote(app, "G 41");
      await at(app, "G 41", 4, 3);
      await app.type("X");
      ok((await app.doc("G 41")).endsWith("texXt 41"), "typed");
      await app.key("ArrowUp");
      await inNote(app, "G 01");
      // Typing before the far note has loaded keeps the caret.
      await app.until(() => !window.e2e.scope("G 41"));
      await app.key("ArrowDown", { up: false });
      await app.type("Y");
      await sleep(600);
      const { note } = await caret(app);
      const written = (await app.doc(note)).includes("Y");
      ok(written, `Y is in ${note}`);
    },
    "a walk through 40 notes and back keeps the caret in sight": async (
      app,
    ) => {
      await open(app, "W.base", 2);
      await put(app, "W 01", 1, 2);
      /** Pixels between the caret and the nearest edge of the free area. */
      const room = () =>
        app.run(() => {
          const leaf = window.e2e.leaf();
          const box = (selector) =>
            leaf.querySelector(selector).getBoundingClientRect();
          const view = document.activeElement.cmTile.view;
          const at = view.coordsAtPos(view.state.selection.main.head);
          return Math.min(
            at.top - box(".bases-live-feed-sticky-header").bottom,
            box(".bases-view").bottom - at.bottom,
          );
        });
      const total = Array.from(
        { length: 40 },
        (_, i) => 2 + (((i + 1) * 5) % 23),
      ).reduce((a, b) => a + b);
      for (const [name, goal] of [
        ["ArrowDown", "W 40"],
        ["ArrowUp", "W 01"],
      ]) {
        const seen = [(await caret(app)).note];
        let steps = 0;
        for (; steps < total + 60; steps++) {
          await app.key(name, { repeat: steps > 0 });
          const { note, line } = await caret(app);
          if (note !== seen.at(-1)) seen.push(note);
          if (steps % 4 === 0) {
            await sleep(30);
            const px = await room();
            ok(px > -1, `${note}:${line} is ${px} px out of sight`);
          }
          if (note === goal) break;
        }
        const expected = Array.from(
          { length: 40 },
          (_, i) => `W ${String(i + 1).padStart(2, "0")}`,
        );
        if (name === "ArrowUp") expected.reverse();
        equal(seen, expected, name);
      }
      await sleep(300);
      for (const [file, text] of Object.entries(files))
        if (file.startsWith("W ")) equal(await app.read(file), text, file);
    },
    "leaving an edited note does not move the caret with it": async (app) => {
      await open(app, "M.base", 3);
      const [first, second, third] = await app.titles();
      await put(app, second, 1, 99);
      await app.type("!");
      await app.key("ArrowDown");
      await inNote(app, third);
      await app.until((note) => window.e2e.titles()[0] === note, [second], {
        timeout: 6000,
        label: "sorted again",
      });
      equal(await app.titles(), [second, first, third], "order");
      equal((await caret(app)).note, third, "caret");
      await app.type("?");
      ok((await app.doc(third)).includes("?"), "typed");
    },
    "shown properties are passed on the way up": async (app) => {
      await open(app, "P.base", 2);
      await put(app, "P 2", 4, 1);
      await app.key("ArrowUp");
      equal(
        await app.run(() =>
          document.activeElement.classList.contains(
            "metadata-properties-heading",
          ),
        ),
        true,
        "properties",
      );
      await app.key("ArrowUp");
      await at(app, "P 1", 4, 0);
      await app.key("ArrowDown");
      equal((await caret(app)).note, "P 2", "down");
    },
    "a feed inside a note keeps to its own notes": async (app) => {
      await open(app, "L.base", 2);
      await app.until(
        () =>
          document.querySelectorAll(
            ".cm-content .bases-live-feed-list-item .cm-content",
          ).length === 2,
        [],
        { label: "inner feed" },
      );
      const inner = () =>
        app.run(() => {
          const row = document.activeElement?.closest(
            ".bases-live-feed-list-item",
          );
          return [
            row?.querySelector(".bases-live-feed-entry-title")?.textContent,
            !!row?.parentElement.closest(".cm-content"),
          ];
        });
      await app.run(() => {
        const row = [
          ...document.querySelectorAll(
            ".cm-content .bases-live-feed-list-item",
          ),
        ].find((row) => row.textContent.includes("L 1"));
        row.querySelector(".cm-content").cmTile.view.focus();
        const { view } = row.querySelector(".cm-content").cmTile;
        view.dispatch({ selection: { anchor: view.state.doc.length } });
      });
      equal(await inner(), ["L 1", true], "start");
      await app.key("ArrowDown");
      await sleep(200);
      equal(await inner(), ["L 3", true], "skips the note without an editor");
    },
  },
);
