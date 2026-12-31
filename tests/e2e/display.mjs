import { fixtureFiles } from "../../scripts/generate-fixture-vault.mjs";
import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const view = (prefix, extra) =>
  `filters:\n  and:\n    - file.ext == "md"\n    - file.name.startsWith("${prefix}")\nviews:\n  - type: ${VIEW}\n    name: Main\n${extra}`;
const paragraphs = (n) =>
  Array.from({ length: n }, (_, i) => `line ${i}\n`).join("\n");
const image = Object.entries(fixtureFiles({ notes: 10, seed: 1 })).find(
  ([path]) => path.endsWith(".png"),
);
const files = {
  "D.base": view(
    "D ",
    "    showCreated: true\n    showModified: true\n    showTags: true\n    sort:\n      - property: file.mtime\n        direction: DESC\n",
  ),
  "Off.base": view("D ", ""),
  "H.base": view(
    "H ",
    '    displayMode: reading\n    readingMaxHeight: "320"\n',
  ),
  "D 1.md":
    "---\ntags: [Alpha, beta, 업무/회의]\n---\n#alpha #Beta/child inline #업무/회의\n",
  "D 2.md": "no tags here\n",
  "D 3.md": "---\ntags: only\n---\nthird\n",
  "H 1.md": "short\n",
  "H 2.md": paragraphs(40) + "\n[[H 1|hidden link]]\n",
  "H 3.md": `![[${image[0]}]]\n\n![[${image[0]}]]\n\n![[${image[0]}]]\n`,
  "H 4.md": "```js\n" + "code();\n".repeat(60) + "```\n",
  "H 5.md": paragraphs(30),
  "H 6.md": "| a |\n| - |\n" + "| row |\n".repeat(30),
  [image[0]]: image[1],
};
for (let i = 7; i < 20; i++) files[`H ${i}.md`] = paragraphs(5);

const meta = (app, note) =>
  app.run((note) => {
    const el = window.e2e.scope(note)?.querySelector(".bases-live-feed-meta");
    return (
      el && {
        times: [...el.querySelectorAll("time")].map((t) => t.dateTime),
        titles: [...el.querySelectorAll("[title]")].map(
          (t) => t.title.split(":")[0],
        ),
        tags: [...el.querySelectorAll(".bases-live-feed-tag")].map(
          (t) => t.textContent,
        ),
      }
    );
  }, note);
const body = (app, note) =>
  app.run((note) => {
    const row = window.e2e.scope(note);
    if (!row) return null;
    const outer = row.querySelector(".bases-live-feed-body");
    return {
      height: outer.offsetHeight,
      full: outer.firstElementChild.offsetHeight,
      button: row.querySelector(".bases-live-feed-more")?.textContent ?? null,
    };
  }, note);
const settle = async (app, note, test) =>
  app.until(
    (note, test) => {
      const row = window.e2e.scope(note);
      const outer = row?.querySelector(".bases-live-feed-body");
      if (!outer) return false;
      const button =
        row.querySelector(".bases-live-feed-more")?.textContent ?? null;
      return new Function("height", "full", "button", `return ${test}`)(
        outer.offsetHeight,
        outer.firstElementChild.offsetHeight,
        button,
      );
    },
    [note, test],
    { label: `${note}: ${test}` },
  );
const scroller = (app, top) =>
  app.run(
    (top) =>
      void (window.e2e.leaf().querySelector(".bases-view").scrollTop = top),
    top,
  );

await suite(
  "display",
  { files },
  {
    "dates and tags come from the file, without duplicates": async (app) => {
      await app.open("Off.base", { wait: ".cm-content" });
      equal(await meta(app, "D 1"), null, "no element when everything is off");
      await app.open("D.base", { wait: ".bases-live-feed-meta" });
      const { times, titles, tags } = await meta(app, "D 1");
      equal(tags, ["#Alpha", "#beta", "#업무/회의", "#Beta/child"]);
      equal(titles, ["Created", "Modified"]);
      const stat = await app.run(
        () => window.app.vault.getFileByPath("D 1.md").stat,
      );
      equal(times, [
        new Date(stat.ctime).toISOString(),
        new Date(stat.mtime).toISOString(),
      ]);
      equal((await meta(app, "D 2")).tags, []);
      await app.click(await app.at(".bases-live-feed-toggle", "D 1"));
      equal((await meta(app, "D 1")).tags.length, 4, "collapsed notes keep it");
      await app.click(await app.at(".bases-live-feed-toggle", "D 1"));
    },
    "it follows edits and renames without replacing the editor": async (
      app,
    ) => {
      await app.clickLine("D 3", "third");
      await app.run(() => void (window.kept = window.e2e.view("D 3")));
      const before = await meta(app, "D 3");
      await app.type(" #added ");
      await app.run(() => window.app.workspace.activeEditor.requestSave.run());
      await app.until(
        () =>
          window.e2e
            .scope("D 3")
            ?.querySelector(".bases-live-feed-meta")
            ?.textContent.includes("#added"),
        [],
        { label: "new tag" },
      );
      ok((await meta(app, "D 3")).times[1] > before.times[1], "modified time");
      equal(
        await app.run(() => [
          window.kept === window.e2e.view("D 3"),
          window.e2e.focused("D 3"),
        ]),
        [true, true],
      );
      await app.run(() =>
        window.app.fileManager.renameFile(
          window.app.vault.getFileByPath("D 2.md"),
          "D 2b.md",
        ),
      );
      await app.until(
        () =>
          window.e2e.titles().includes("D 2b") &&
          !!window.e2e.scope("D 2b").querySelector(".bases-live-feed-meta"),
      );
      await app.key("Escape");
    },
    "a narrow pane wraps the tags": async (app) => {
      const overflow = await app.run(async () => {
        const el = window.e2e
          .leaf()
          .querySelector(".bases-live-feed-container");
        el.style.width = "220px";
        await new Promise((r) => setTimeout(r, 150));
        const wide = [
          ...el.querySelectorAll(
            ".bases-live-feed-meta, .bases-live-feed-entry-heading, .bases-live-feed-sticky-header",
          ),
        ].some((e) => e.scrollWidth > e.clientWidth + 1);
        el.style.width = "";
        return wide;
      });
      equal(overflow, false);
    },
    "long notes are cut and short ones are not": async (app) => {
      await app.open("H.base", { wait: ".markdown-preview-view" });
      await settle(app, "H 2", "height === 320 && button === 'Show more'");
      const short = await body(app, "H 1");
      ok(short.height < 100 && !short.button, JSON.stringify(short));
      for (const note of ["H 3", "H 4", "H 6"]) {
        await app
          .until(
            (n) => {
              const r = window.e2e.scope(n);
              r?.scrollIntoView({ block: "center" });
              return !!r;
            },
            [note],
          )
          .catch(() => scroller(app, 1200));
        await settle(app, note, "height === 320 && full > 344");
      }
      await scroller(app, 0);
    },
    "both thresholds hold near the limit": async (app) => {
      await scroller(app, 0);
      await app.until(
        () =>
          !!window.e2e.scope("H 1")?.querySelector(".markdown-preview-view p"),
      );
      const states = await app.run(async () => {
        const row = window.e2e.scope("H 1");
        const inner = row.querySelector(".bases-live-feed-body-content");
        const probe = inner.createDiv();
        const seen = [];
        const base = inner.offsetHeight;
        for (const height of [300, 320, 343, 345, 343, 321, 320, 340]) {
          probe.style.height = `${height - base}px`;
          await new Promise((r) => setTimeout(r, 60));
          seen.push([
            inner.offsetHeight,
            !!row.querySelector(".bases-live-feed-more"),
          ]);
        }
        probe.remove();
        return seen;
      });
      equal(states, [
        [300, false],
        [320, false],
        [343, false],
        [345, true],
        [343, true],
        [321, true],
        [320, false],
        [340, false],
      ]);
    },
    "Show more survives scrolling, and Show less returns to the note": async (
      app,
    ) => {
      await app.click(await app.at(".bases-live-feed-more", "H 2"));
      await settle(app, "H 2", "height === full && button === 'Show less'");
      await scroller(app, 5000);
      await sleep(150);
      await scroller(app, 0);
      await settle(app, "H 2", "height > 344 && button === 'Show less'");
      await app.click(await app.at(".bases-live-feed-more", "H 2"));
      await settle(app, "H 2", "height === 320 && button === 'Show more'");
      await sleep(100);
      const gap = await app.run(
        () =>
          Math.round(
            window.e2e.scope("H 2").getBoundingClientRect().top -
              window.e2e
                .leaf()
                .querySelector(".bases-live-feed-sticky-header")
                .getBoundingClientRect().bottom,
          ) || 0,
      );
      ok(gap >= 0 && gap <= 2, `title is ${gap}px below the bar`);
    },
    "Tab to a covered link opens the note": async (app) => {
      await scroller(app, 0);
      await settle(app, "H 2", "button === 'Show more'");
      const before = await app.run(() => {
        const link = window.e2e.scope("H 2").querySelector("a.internal-link");
        link.focus();
        return [
          document.activeElement === link,
          window.e2e.scope("H 2").querySelector(".bases-live-feed-body")
            .scrollTop,
        ];
      });
      equal(before, [true, 0], "focus without inner scrolling");
      await settle(app, "H 2", "height === full && button === 'Show less'");
    },
    "a new height limit returns to the title of the note": async (app) => {
      const limit = (value) =>
        app.run(
          (value) =>
            window.app.workspace.activeLeaf.view.controller.view.config.set(
              "readingMaxHeight",
              value,
            ),
          value,
        );
      // The case above left the note open.
      await app.click(await app.at(".bases-live-feed-more", "H 2"));
      await settle(app, "H 2", "button === 'Show more'");
      await limit("0");
      await app.until(() => !window.e2e.leaf().querySelector(".is-limited"));
      await app.until(() => {
        const row = window.e2e.scope("H 2");
        const scroller = window.e2e.leaf().querySelector(".bases-view");
        scroller.scrollTop = row.offsetTop + 1200;
        return row.offsetHeight > 1500;
      });
      await sleep(200);
      await limit("320");
      await settle(app, "H 2", "height === 320");
      await sleep(200);
      const [title, gap] = await app.run(() => {
        const bar = window.e2e
          .leaf()
          .querySelector(".bases-live-feed-sticky-header");
        const row = window.e2e.scope("H 2");
        return [
          bar.textContent,
          Math.round(
            row.getBoundingClientRect().top -
              bar.getBoundingClientRect().bottom,
          ) || 0,
        ];
      });
      equal([title, gap], ["H 2", 0]);
    },
    "Live Preview is never cut": async (app) => {
      await app.click(await app.at(".bases-live-feed-mode"));
      await app.until(() => !!window.e2e.view("H 1"));
      await app.until(
        () =>
          [
            ...document.querySelectorAll(
              ".workspace-leaf.mod-active .bases-live-feed-more",
            ),
          ].length === 0,
      );
    },
  },
);
