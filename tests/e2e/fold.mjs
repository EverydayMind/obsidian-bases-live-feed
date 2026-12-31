import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const byName = (prefix) =>
  `filters:\n  and:\n    - file.ext == "md"\n    - file.name.startsWith("${prefix}")\nviews:\n`;
const files = {
  "A.base": `${byName("A ")}  - type: ${VIEW}\n    name: One\n  - type: ${VIEW}\n    name: Two\n`,
  "M.base": `${byName("M ")}  - type: ${VIEW}\n    name: Recent\n    sort:\n      - property: file.mtime\n        direction: DESC\n`,
  "F.base": `filters:\n  and:\n    - keep == true\nviews:\n  - type: ${VIEW}\n    name: Keep\n`,
};
for (let i = 1; i <= 30; i++)
  files[`A ${String(i).padStart(2, "0")}.md`] =
    `body of A${i}\n\nend of A${i}\n`;
files["A 03.md"] = Array.from(
  { length: 120 },
  (_, i) => `long paragraph ${i}\n`,
).join("\n");
for (let i = 1; i <= 8; i++)
  files[`M ${i}.md`] = `body of M${i}\n\nend of M${i}\n`;
for (let i = 1; i <= 4; i++)
  files[`F ${i}.md`] = `---\nkeep: true\n---\nbody of F${i}\n`;

const toggle = ".bases-live-feed-toggle";
const switchView = (app, name) =>
  app.run((name) => {
    const { workspace } = window.app;
    return workspace.openLinkText(`A.base#${name}`, "", false);
  }, name);
/** Gives the notes different modification times, newest first by number. */
const stagger = (app) =>
  app.run(async () => {
    const { adapter } = window.app.vault;
    for (let i = 8; i >= 1; i--) {
      const file = window.app.vault.getFileByPath(`M ${i}.md`);
      await window.app.vault.modify(file, `body of M${i}\n\nend of M${i}\n`, {
        mtime: 1.7e12 + (8 - i) * 60000,
      });
    }
    return adapter.exists("M 1.md");
  });
const openRecent = async (app) => {
  await app.run(() =>
    window.app.workspace.getLeaf().setViewState({ type: "empty" }),
  );
  await stagger(app);
  await app.open("M.base", { wait: ".cm-content" });
  await app.until(
    () => window.e2e.titles().slice(0, 3).join() === "M 1,M 2,M 3",
    [],
    { label: "staggered order" },
  );
  await app.until(
    () => !document.querySelector(".bases-live-feed-loading-placeholder"),
  );
};

await suite(
  "fold",
  { files },
  {
    "text typed just before collapsing is there when expanded at once": async (
      app,
    ) => {
      await app.open("A.base", { wait: ".cm-content" });
      for (let i = 0; i < 5; i++) {
        await app.clickLine("A 01", "body of A1");
        await app.type(`가${i}`);
        const button = await app.at(toggle, "A 01");
        await app.click(button);
        equal(
          await app.run(
            () =>
              !!window.e2e
                .scope("A 01")
                .querySelector(
                  ".cm-content, .bases-live-feed-loading-placeholder",
                ),
          ),
          false,
          "collapsed card",
        );
        await app.click(button);
        const text = await app.until(
          () => window.e2e.view("A 01")?.state.doc.toString(),
          [],
          { label: "editor again" },
        );
        ok(text.includes(`가${i}\n`), `round ${i}: ${text}`);
      }
      equal(
        (await app.read("A 01.md")).split("\n")[0],
        "body of A1가0가1가2가3가4",
      );
    },
    "a syllable being composed survives collapsing": async (app) => {
      await app.clickLine("A 02", "body of A2");
      await app.compose("하");
      await app.compose("한");
      await app.click(await app.at(toggle, "A 02"));
      await app.until(
        () =>
          window.app.vault.adapter
            .read("A 02.md")
            .then((t) => t.startsWith("body of A2한\n")),
        [],
        { label: "composed text on disk" },
      );
      await app.click(await app.at(toggle, "A 02"));
      await app.until(
        () =>
          window.e2e.view("A 02")?.state.doc.line(1).text === "body of A2한",
      );
    },
    "collapsing survives scrolling and a rename, and reports its state": async (
      app,
    ) => {
      await app.click(await app.at(toggle, "A 01"));
      equal(
        await app.run(() => {
          const button = window.e2e.scope("A 01").querySelector("button");
          return [
            button.getAttribute("aria-expanded"),
            button.getAttribute("aria-label"),
          ];
        }),
        ["false", "Expand note: A 01"],
      );
      await app.run(
        () => (window.e2e.leaf().querySelector(".bases-view").scrollTop = 1e6),
      );
      await app.until(() => window.e2e.titles().includes("A 30"));
      await app.run(() =>
        window.app.fileManager.renameFile(
          window.app.vault.getFileByPath("A 01.md"),
          "A 00.md",
        ),
      );
      await app.run(
        () => (window.e2e.leaf().querySelector(".bases-view").scrollTop = 0),
      );
      await app.until(() => window.e2e.titles()[0] === "A 00");
      equal(
        await app.run(() => [
          !!window.e2e.scope("A 00").querySelector(".cm-content"),
          window.e2e.scope("A 00").offsetHeight < 80,
        ]),
        [false, true],
      );
    },
    "two views and two tabs keep their own state": async (app) => {
      await app.run(
        () => (window.e2e.leaf().querySelector(".bases-view").scrollTop = 900),
      );
      await switchView(app, "Two");
      await app.until(
        () => window.e2e.titles()[0] === "A 00" && !!window.e2e.view("A 00"),
        [],
        { label: "view Two is expanded" },
      );
      equal(
        await app.run(
          () => window.e2e.leaf().querySelector(".bases-view").scrollTop,
        ),
        0,
        "scroll position",
      );
      await switchView(app, "One");
      await app.until(
        () => !!window.e2e.scope("A 00") && !window.e2e.view("A 00"),
        [],
        { label: "view One is still collapsed" },
      );
      await app.open("A.base", { newTab: true, wait: ".cm-content" });
      await app.until(() => !!window.e2e.view("A 00"), [], {
        label: "new tab is expanded",
      });
      await app.run(() => window.app.workspace.activeLeaf.detach());
    },
    "collapsing a tall note from inside returns to its title": async (app) => {
      await switchView(app, "Two");
      await app.until(
        () => !!window.e2e.view("A 00") && !!window.e2e.view("A 03"),
        [],
        { label: "view Two" },
      );
      await app.run(() => {
        window.e2e.scope("A 03").querySelector("button").focus();
        window.e2e.leaf().querySelector(".bases-view").scrollTop += 2500;
      });
      await sleep(120);
      ok(
        await app.run(() => !!window.e2e.scope("A 03")),
        "still inside the note",
      );
      await app.run(() =>
        window.e2e.scope("A 03").querySelector("button").click(),
      );
      await sleep(120);
      const offset = await app.run(() => {
        const bar = window.e2e
          .leaf()
          .querySelector(".bases-live-feed-sticky-header");
        return [
          bar.textContent,
          Math.round(
            window.e2e.scope("A 03").getBoundingClientRect().top -
              bar.getBoundingClientRect().bottom,
          ),
        ];
      });
      equal(offset, ["A 03", 0]);
    },
    "the focused note stays put when its save changes the order": async (
      app,
    ) => {
      await openRecent(app);
      await app.clickLine("M 3", "body of M3");
      await app.type("!");
      const top = await app.run(
        () => window.e2e.scope("M 3").getBoundingClientRect().top,
      );
      await app.run(() => window.app.workspace.activeEditor.requestSave.run());
      await app.until(() =>
        window.app.vault.adapter.read("M 3.md").then((t) => t.includes("!")),
      );
      await sleep(200);
      equal(
        (await app.titles()).slice(0, 4),
        ["M 1", "M 2", "M 3", "M 4"],
        "order while focused",
      );
      // Another note moves from below to above the focused one.
      await app.run(() =>
        window.app.vault.modify(
          window.app.vault.getFileByPath("M 4.md"),
          "changed\n\nelsewhere\n\n\nM4\n",
        ),
      );
      await app.until(() => window.e2e.titles()[0] === "M 4", [], {
        label: "external change moves M 4",
      });
      equal(
        await app.run(() => window.e2e.focused("M 3")),
        true,
        "focus after the move",
      );
      ok(
        Math.abs(
          (await app.run(
            () => window.e2e.scope("M 3").getBoundingClientRect().top,
          )) - top,
        ) <= 1 || (await app.titles()).indexOf("M 3") === 2,
        "position",
      );
      await app.type("?");
      ok((await app.doc("M 3")).startsWith("body of M3!?"), "typing continues");
      await app.key("Escape");
      await app.until(() => window.e2e.titles()[0] === "M 3", [], {
        label: "moves after focus leaves",
      });
    },
    "a slow click right after typing reaches its target": async (app) => {
      for (const [name, target, done] of [
        [
          "button",
          () => app.at(toggle, "M 2"),
          () => app.run(() => !window.e2e.view("M 2")),
        ],
        [
          "other card",
          () => app.until(() => window.e2e.lineEnd("M 5", "body of M5")),
          () => app.run(() => window.e2e.focused("M 5")),
        ],
        [
          "title",
          () => app.at(".bases-live-feed-entry-title", "M 2"),
          () =>
            app.run(
              () => window.app.workspace.getActiveFile()?.path === "M 2.md",
            ),
        ],
      ]) {
        await openRecent(app);
        await app.clickLine("M 4", "end of M4");
        await app.type("x");
        const point = await target();
        await app.click(point, { hold: 160 });
        await sleep(80);
        ok(await done(), `${name} click was lost`);
        ok((await app.read("M 4.md")).includes("end of M4x"), "saved");
      }
    },
    "a click counts although a note above grows or shrinks meanwhile": async (
      app,
    ) => {
      await app.open("A.base", { wait: ".cm-content" });
      await app.until(() => {
        window.e2e.leaf().querySelector(".bases-view").scrollTop = 0;
        return (
          window.e2e.index("A 02") === 1 &&
          !!window.e2e.view("A 02") &&
          !document.querySelector(".bases-live-feed-loading-placeholder")
        );
      });
      for (const height of ["1500px", "0px"]) {
        const point = await app.at(toggle, "A 02");
        await app.mouse("mousePressed", point);
        await app.run((height) => {
          window.probe ??= window.e2e
            .rows()[0]
            .querySelector(".bases-live-feed-entry-content")
            .createDiv();
          window.probe.style.height = height;
        }, height);
        await sleep(150);
        await app.mouse("mouseReleased", point);
        await app.until(
          (collapsed) =>
            !window.e2e
              .scope("A 02")
              .querySelector(".bases-live-feed-entry-content") === collapsed,
          [height !== "0px"],
          { label: `A 02 after ${height}` },
        );
      }
    },
    "text typed right before scrolling away is saved": async (app) => {
      await app.open("A.base", { wait: ".cm-content" });
      await app.clickLine("A 02", "end of A2");
      await app.type(" 스크롤");
      await app.key("Escape");
      await app.run(() => {
        window.e2e.leaf().querySelector(".bases-view").scrollTop = 1e6;
      });
      await app.until(() => !window.e2e.scope("A 02"), [], { label: "gone" });
      await app.until(
        () =>
          window.app.vault.adapter
            .read("A 02.md")
            .then((t) => t.includes("end of A2 스크롤")),
        [],
        { label: "on disk" },
      );
    },
    "the title opens the note, also in a new tab, and has a menu": async (
      app,
    ) => {
      await app.open("F.base", { wait: ".cm-content" });
      const title = ".bases-live-feed-entry-title";
      const leaves = () =>
        app.run(() => {
          const open = [];
          window.app.workspace.iterateRootLeaves(
            (l) => void open.push(l.view.file?.path),
          );
          return open;
        });
      const before = await leaves();
      await app.click(await app.at(title, "F 3"), { modifiers: 2 });
      await app.until(
        () => window.app.workspace.getActiveFile()?.path === "F 3.md",
      );
      equal((await leaves()).length, before.length + 1, "new tab");
      await sleep(300); // Obsidian fails if a tab closes before it has loaded.
      await app.run(() => window.app.workspace.activeLeaf.detach());
      const point = await app.at(title, "F 3");
      await app.click(point, { button: "right", buttons: 2 });
      await app.until(() => !!document.querySelector(".menu"), [], {
        label: "menu",
      });
      await app.key("Escape");
      await app.click(await app.at(title, "F 3"));
      await app.until(
        () => window.app.workspace.getActiveFile()?.path === "F 3.md",
      );
      equal((await leaves()).length, before.length, "same tab");
    },
    "losing the whole window keeps the focused editor": async (app) => {
      await openRecent(app);
      await app.clickLine("M 5", "body of M5");
      await app.type("z");
      await app.run(() => void (window.kept = window.e2e.view("M 5")));
      await app.send("Emulation.setFocusEmulationEnabled", { enabled: false });
      await app.run(() => window.electronWindow.blur());
      // Windows ignores this while another program is in front. Then imitate it.
      const real = await app
        .until(() => !document.hasFocus(), [], { timeout: 1000 })
        .catch(() => false);
      if (!real)
        await app.run(() => {
          document.hasFocus = () => false;
          const { activeElement } = document;
          activeElement.dispatchEvent(new FocusEvent("blur"));
          activeElement.dispatchEvent(
            new FocusEvent("focusout", { bubbles: true }),
          );
          window.dispatchEvent(new FocusEvent("blur"));
        });
      await app.until(
        () =>
          window.app.vault.adapter.read("M 5.md").then((t) => t.includes("z")),
        [],
        { label: "saved on blur" },
      );
      await sleep(150);
      const [hasFocus, order] = await app.run(() => [
        document.hasFocus(),
        window.e2e.index("M 5"),
      ]);
      await app.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      if (!real)
        await app.run(() => {
          delete document.hasFocus;
          window.dispatchEvent(new FocusEvent("focus"));
        });
      equal([hasFocus, order], [false, 4], "while another window is active");
      await sleep(80);
      equal(
        await app.run(() => [
          window.kept === window.e2e.view("M 5"),
          window.e2e.focused("M 5"),
          window.e2e.index("M 5"),
        ]),
        [true, true, 4],
      );
      return { realWindowBlur: real };
    },
    "a note that leaves the filter is removed and releases the hold": async (
      app,
    ) => {
      await app.open("F.base", { wait: ".cm-content" });
      await app.clickLine("F 2", "body of F2");
      await app.run(() =>
        window.app.fileManager.processFrontMatter(
          window.app.vault.getFileByPath("F 2.md"),
          (f) => {
            f.keep = false;
          },
        ),
      );
      await app.until(() => !window.e2e.titles().includes("F 2"));
      await app.run(() =>
        window.app.fileManager.processFrontMatter(
          window.app.vault.getFileByPath("F 2.md"),
          (f) => {
            f.keep = true;
          },
        ),
      );
      await app.until(() => window.e2e.titles().join() === "F 1,F 2,F 3,F 4");
    },
  },
);
