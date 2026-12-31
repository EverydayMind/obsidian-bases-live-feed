import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const view = (prefix, extra = "") =>
  `filters:\n  and:\n    - file.ext == "md"\n    - file.name.startsWith("${prefix}")\nviews:\n  - type: ${VIEW}\n    name: Main\n${extra}`;
const files = {
  "R.base": view("R "),
  "G.base": view(
    "R ",
    "    groupBy:\n      property: note.kind\n      direction: ASC\n",
  ),
  "L.base": view("L "),
  "Loop.base": view("Loop"),
  "Loop note.md": "before\n\n![[Loop.base]]\n\nafter\n",
  "Code.md": "intro\n\n```base\n" + view("R ") + "```\n",
};
for (let i = 1; i <= 25; i++)
  files[`R ${String(i).padStart(2, "0")}.md`] =
    `---\nkind: ${i % 2 ? "odd" : "even"}\n---\nstart of R${i}\n\n- [ ] box ${i}\n\nlink [[R 01]] and $x^2$\n\n| a | b |\n| - | - |\n| 1 | 2 |\n`;
for (let i = 1; i <= 4; i++)
  files[`L ${i}.md`] = Array.from(
    { length: 80 },
    (_, n) => `L${i} paragraph ${n} with some words to read\n`,
  ).join("\n");

const modeButton = ".bases-live-feed-mode";
const editors = (app) =>
  app.run(
    () =>
      window.e2e
        .leaf()
        .querySelectorAll(
          ".bases-live-feed-embed > .markdown-embed-content .cm-editor",
        ).length,
  );
const pressed = (app) =>
  app.run(
    (s) =>
      window.e2e.leaf().querySelector(s).getAttribute("aria-pressed") ===
      "true",
    modeButton,
  );
const setMode = async (app, reading) => {
  if ((await pressed(app)) !== reading)
    await app.click(await app.at(modeButton));
  await app.until(
    (s, r) =>
      window.e2e.leaf().querySelector(s).getAttribute("aria-pressed") ===
      String(r),
    [modeButton, reading],
    { label: `reading ${reading}` },
  );
};

await suite(
  "reading",
  { files },
  {
    "the button switches the view, is stored in the base and reaches other tabs":
      async (app) => {
        await app.open("R.base", { wait: ".cm-content" });
        await app.open("R.base", { newTab: true, wait: ".cm-content" });
        await setMode(app, true);
        await app.until(
          () =>
            window.app.vault.adapter
              .read("R.base")
              .then((t) => /displayMode: reading/.test(t)),
          [],
          { label: "stored" },
        );
        equal(await editors(app), 0, "editors");
        await app.run(() => window.app.workspace.activeLeaf.detach());
        await app.until(
          (s) =>
            window.e2e.leaf().querySelector(s)?.getAttribute("aria-pressed") ===
            "true",
          [modeButton],
          { label: "other tab" },
        );
        await setMode(app, false);
        await app.until(() => !!window.e2e.view("R 01"));
      },
    "50 switches with unsaved text match on screen and on disk": async (
      app,
    ) => {
      let expected = "start of R1";
      let slowest = 0;
      for (let i = 0; i < 50; i++) {
        await app.clickLine("R 01", "start of R1");
        const text = `가${i}`;
        await app.type(text);
        expected += text;
        await app.click(await app.at(modeButton));
        const began = Date.now();
        await app.until(
          (expected) => {
            const shown = window.e2e
              .scope("R 01")
              .querySelector(".markdown-preview-view p");
            return !!shown?.checkVisibility() && shown.textContent === expected;
          },
          [expected],
          { label: `round ${i} on screen` },
        );
        slowest = Math.max(slowest, Date.now() - began);
        await app.until(
          (expected) =>
            window.app.vault.adapter
              .read("R 01.md")
              .then((t) => t.includes(`\n${expected}\n`)),
          [expected],
          { label: `round ${i} on disk` },
        );
        await setMode(app, false);
        await app.until(
          (expected) =>
            !!window.e2e.view("R 01")?.state.doc.toString().includes(expected),
          [expected],
          { label: `round ${i} editor` },
        );
      }
      return { slowestMs: slowest };
    },
    "toggling 20 times without waiting ends in the last mode": async (app) => {
      const point = await app.at(modeButton);
      for (let i = 0; i < 20; i++) {
        await app.click(point);
        await sleep(15 + (i % 4) * 30);
      }
      await sleep(250);
      const reading = await pressed(app);
      const count = await editors(app);
      ok(
        reading ? count === 0 : count >= 1,
        `reading ${reading}, editors ${count}`,
      );
      await setMode(app, true);
      await app.until(() => !window.e2e.leaf().querySelector(".cm-editor"));
    },
    "reading mode never creates an editor": async (app) => {
      const seen = await app.run(async () => {
        const scroller = window.e2e.leaf().querySelector(".bases-view");
        let editors = 0;
        const observer = new MutationObserver(
          () => (editors += scroller.querySelectorAll(".cm-editor").length),
        );
        observer.observe(scroller, { childList: true, subtree: true });
        for (let i = 0; i < 40; i++) {
          scroller.scrollTop = (i % 20) * 300;
          await new Promise(requestAnimationFrame);
        }
        scroller.scrollTop = 0;
        await new Promise((r) => setTimeout(r, 200));
        observer.disconnect();
        return editors;
      });
      equal(seen, 0);
      const text = await app.until(() => {
        const p = window.e2e
          .scope("R 02")
          ?.querySelector(".markdown-preview-view p");
        if (!p) return null;
        const r = p.getBoundingClientRect();
        return { x: r.x + 20, y: r.y + r.height / 2 };
      });
      await app.click(text);
      await sleep(100);
      equal(await editors(app), 0, "click on the text");
    },
    "a jump is not taken back when a note above changes its height": async (
      app,
    ) => {
      const result = await app.run(async () => {
        const scroller = window.e2e.leaf().querySelector(".bases-view");
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        scroller.scrollTop = 3000;
        await wait(600);
        // Start inside a row, so that the list keeps the one above it mounted.
        const top = window.e2e
          .rows()
          .find((row) => row.offsetTop + row.offsetHeight > 3000);
        scroller.scrollTop = top.offsetTop + 100;
        await wait(600);
        const above = window.e2e
          .rows()
          .find((row) => Number(row.dataset.index) === top.dataset.index - 1);
        await new Promise(requestAnimationFrame);
        // Both reach the list in this frame, before the scroll event.
        above.firstElementChild.style.paddingBottom = "50px";
        scroller.scrollTop = 0;
        await wait(200);
        return scroller.scrollTop;
      });
      equal(result, 0);
    },
    "a checkbox works and an external change appears": async (app) => {
      await app.click(await app.at("input[type=checkbox]", "R 02"));
      await app.until(
        () =>
          window.app.vault.adapter
            .read("R 02.md")
            .then((t) => t.includes("- [x] box 2")),
        [],
        { label: "checkbox saved" },
      );
      await app.run(() =>
        window.app.vault.adapter.write(
          "R 03.md",
          "---\nkind: odd\n---\nchanged outside\n",
        ),
      );
      await app.until(
        () =>
          !!window.e2e.scope("R 03")?.textContent.includes("changed outside"),
        [],
        { label: "external change" },
      );
      equal(await editors(app), 0);
    },
    "collapsed notes and groups survive a switch": async (app) => {
      await app.open("G.base", { wait: ".bases-live-feed-group" });
      await setMode(app, false);
      await app.click(await app.at(".is-group button"));
      await app.until(() => window.e2e.titles()[1] === "odd");
      await app.click(await app.at(".bases-live-feed-toggle", "R 03"));
      for (const reading of [true, false]) {
        await setMode(app, reading);
        await app.until(() => {
          window.e2e.leaf().querySelector(".bases-view").scrollTop = 0;
          return window.e2e.titles()[0] === "even";
        });
        await sleep(100);
        equal(
          await app.run(() => [
            window.e2e.titles().slice(0, 2),
            !!window.e2e
              .scope("R 03")
              ?.querySelector(".bases-live-feed-entry-content"),
          ]),
          [["even", "odd"], false],
        );
      }
    },
    "the place in a long note is kept": async (app) => {
      await app.open("L.base", { wait: ".cm-content" });
      await sleep(200);
      const place = () =>
        app.run(() => {
          const scroller = window.e2e.leaf().querySelector(".bases-view");
          const bar = window.e2e
            .leaf()
            .querySelector(".bases-live-feed-sticky-header");
          const edge = bar.getBoundingClientRect().bottom;
          const row = window.e2e
            .rows()
            .find((r) => r.getBoundingClientRect().bottom > edge + 1);
          return [
            bar.textContent,
            Math.round(edge - row.getBoundingClientRect().top),
            scroller.scrollTop,
          ];
        });
      await app.run(
        () =>
          void (window.e2e.leaf().querySelector(".bases-view").scrollTop =
            2000),
      );
      await sleep(150);
      await app.run(
        () =>
          void (window.e2e.leaf().querySelector(".bases-view").scrollTop +=
            4000),
      );
      await sleep(400);
      const before = await place();
      await setMode(app, true);
      await sleep(500);
      const reading = await place();
      await setMode(app, false);
      await sleep(500);
      const live = await place();
      ok(before[1] > 200, `not inside a note: ${before}`);
      for (const after of [reading, live])
        ok(
          after[0] === before[0] && Math.abs(after[1] - before[1]) <= 2,
          JSON.stringify([before, reading, live]),
        );
      const gaps = await app.run(() =>
        window.e2e
          .rows()
          .some(
            (row, i, all) =>
              i > 0 &&
              Math.abs(
                all[i - 1].offsetTop + all[i - 1].offsetHeight - row.offsetTop,
              ) > 1.5,
          ),
      );
      equal(gaps, false, "gaps or overlaps");
      return { before: before.slice(0, 2), reading: reading[1], live: live[1] };
    },
    "a note that embeds its own feed does not loop": async (app) => {
      await app.open("Loop.base", { wait: ".cm-content" });
      await sleep(300);
      ok(
        (await app.run(
          () =>
            window.e2e.leaf().querySelectorAll(".bases-live-feed-container")
              .length,
        )) <= 2,
        "nested feeds",
      );
    },
    "a base in a code block keeps its view when the mode is stored": async (
      app,
    ) => {
      await app.open("Code.md", {
        wait: ".bases-live-feed-container .cm-content",
      });
      await app.run(
        () =>
          void (window.kept = window.e2e
            .leaf()
            .querySelector(".bases-live-feed-container")),
      );
      await setMode(app, true);
      await app.until(
        () =>
          window.app.vault.adapter
            .read("Code.md")
            .then((t) => t.includes("displayMode: reading")),
        [],
        { label: "stored in the note", timeout: 4000 },
      );
      await sleep(200);
      equal(await app.run(() => window.kept.isConnected), true);
    },
    "switching does not bring back an edit undone in another tab": async (
      app,
    ) => {
      const original = "windows\r\n\r\nline ends\r\n";
      await app.run(
        async (text) => void (await window.app.vault.create("L 0.md", text)),
        original,
      );
      await app.open("L.base", { wait: ".cm-content" });
      await setMode(app, false);
      await app.until(() => !!window.e2e.view("L 0"));
      const shown = (text) =>
        app.until(
          (text) =>
            [...document.querySelectorAll(".bases-live-feed-list-item")].some(
              (row) => row.textContent.includes(text),
            ),
          [text],
          { label: `feed shows ${text}` },
        );
      await app.run(async () => {
        const { workspace, vault } = window.app;
        const leaf = workspace.getLeaf("split");
        await leaf.openFile(vault.getFileByPath("L 0.md"));
        window.other = leaf;
        leaf.view.editor.replaceRange("discarded ", { line: 0, ch: 0 });
      });
      await shown("discarded windows");
      await app.run(() => window.other.view.editor.undo());
      await app.until(
        () =>
          ![...document.querySelectorAll(".bases-live-feed-list-item")].some(
            (row) => row.textContent.includes("discarded"),
          ),
        [],
        { label: "feed follows the undo" },
      );
      await app.run(() => window.other.detach());
      await app.until(
        (s) => !!window.e2e.leaf()?.querySelector(s),
        [modeButton],
      );
      await app.run(
        (text) => window.app.vault.adapter.write("L 0.md", text),
        original,
      );
      await sleep(300);
      await setMode(app, true);
      await sleep(300);
      equal(await app.read("L 0.md"), original, "file");
      await setMode(app, false);
    },
    "without the embed API the note is still shown": async (app) => {
      await app.run(() => {
        const { embedRegistry } = window.app;
        window.savedEmbed = embedRegistry.embedByExtension.md;
        embedRegistry.getEmbedCreator = () => null;
        delete embedRegistry.embedByExtension.md;
      });
      try {
        const notices = () =>
          app.run(
            () =>
              [
                ...window.e2e
                  .leaf()
                  .querySelectorAll(".bases-live-feed-preview-notice"),
              ].filter((n) => n.checkVisibility()).length,
          );
        await app.run(() =>
          window.app.workspace.getLeaf().setViewState({ type: "empty" }),
        );
        await app.open("L.base", {
          wait: ".bases-live-feed-entry-markdown > .markdown-rendered",
        });
        ok((await notices()) > 0, "notice in live mode");
        await setMode(app, true);
        equal(await notices(), 0, "notices in reading mode");
      } finally {
        await app.run(() => {
          const { embedRegistry } = window.app;
          delete embedRegistry.getEmbedCreator; // Uncovers the method of the class.
          embedRegistry.embedByExtension.md = window.savedEmbed;
        });
      }
    },
  },
);
