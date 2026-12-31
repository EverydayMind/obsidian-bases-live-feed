import { fixtureFiles } from "../../scripts/generate-fixture-vault.mjs";
import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const files = fixtureFiles({ notes: 60, seed: 3 });
const properties = {
  status: "note.status",
  rank: "note.rank",
  due: "note.due",
  related: "note.related",
  topics: "note.topics",
  formula: "formula.half",
  empty: "note.nothing",
};
for (const [name, property] of Object.entries(properties)) {
  const view = (type) =>
    `  - type: ${type}\n    name: ${type === "table" ? "Table" : "Live"}\n    groupBy:\n      property: ${property}\n      direction: DESC\n`;
  files[`by ${name}.base`] =
    `filters:\n  and:\n    - file.ext == "md"\nformulas:\n  half: (rank % 5) / 2\nviews:\n${view(VIEW)}${view("table")}`;
}
for (let i = 1; i <= 6; i++)
  files[`G ${i}.md`] =
    `---\nstage: ${i <= 3 ? "a" : "b"}\n---\nbody of G${i}\n`;
files["G.base"] =
  `filters:\n  and:\n    - file.name.startsWith("G ")\nviews:\n  - type: ${VIEW}\n    name: Live\n    groupBy:\n      property: note.stage\n      direction: ASC\n`;
files["Canvas.canvas"] = "{}";

const toggle = ".bases-live-feed-toggle";
const setStage = (app, note, value) =>
  app.run(
    (note, value) =>
      window.app.fileManager.processFrontMatter(
        window.app.vault.getFileByPath(`${note}.md`),
        (f) => {
          f.stage = value;
        },
      ),
    note,
    value,
  );
const bar = (app) =>
  app.run(
    () =>
      window.e2e.leaf().querySelector(".bases-live-feed-sticky-header")
        .textContent,
  );

await suite(
  "groups",
  { files },
  {
    "groups, order and counts match the table view": async (app) => {
      const summary = {};
      for (const name of Object.keys(properties)) {
        const groupsOf = async (view) => {
          await app.run(
            (link) => window.app.workspace.openLinkText(link, "", false),
            `by ${name}.base#${view}`,
          );
          return app.until(
            (view, path) => {
              const { controller, file } = window.app.workspace.activeLeaf.view;
              if (file?.path !== path || controller.viewName !== view)
                return null;
              return controller.view?.data?.groupedData.map((g) => [
                g.key?.toString() ?? null,
                g.entries.filter((e) => e.file.extension === "md").length,
              ]);
            },
            [view, `by ${name}.base`],
            { label: `${name} ${view}` },
          );
        };
        const table = await groupsOf("Table");
        await groupsOf("Live");
        await app.until(
          () => !!window.e2e.leaf().querySelector(".bases-live-feed-group"),
          [],
          { label: `${name} group rows` },
        );
        const shown = [];
        // Collapse everything from the top so that all group rows become visible.
        for (let i = 0; i < 80; i++) {
          const more = await app.run(() => {
            const open = window.e2e
              .leaf()
              .querySelector('.is-group button[aria-expanded="true"]');
            open?.click();
            return !!open;
          });
          if (!more) break;
          await app.run(() => new Promise(requestAnimationFrame));
        }
        const seen = new Map();
        for (let top = 0; ; top += 400) {
          const [rows, end] = await app.run(async (top) => {
            const scroller = window.e2e.leaf().querySelector(".bases-view");
            scroller.scrollTop = top;
            await new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            );
            return [
              [
                ...document.querySelectorAll(
                  ".workspace-leaf.mod-active .is-group",
                ),
              ].map((r) => [
                Number(r.dataset.index),
                r.querySelector(".bases-live-feed-group-label").textContent,
                parseInt(r.querySelector(".bases-live-feed-count").textContent),
              ]),
              scroller.scrollTop + scroller.clientHeight >=
                scroller.scrollHeight - 1,
            ];
          }, top);
          for (const [index, label, count] of rows)
            seen.set(index, [label, count]);
          if (end) break;
        }
        for (const index of [...seen.keys()].sort((a, b) => a - b))
          shown.push(seen.get(index));
        const expected = table
          .filter(([, n]) => n > 0)
          .map(([label, n]) => [
            label === "null" || label === null || label === ""
              ? "No value"
              : label,
            n,
          ]);
        equal(shown, expected, name);
        summary[name] = shown.length;
      }
      return summary;
    },
    "a collapsed group hides its notes and keeps their own state": async (
      app,
    ) => {
      await app.open("G.base", { wait: ".cm-content" });
      await app.click(await app.at(toggle, "G 2"));
      const group = await app.at(".is-group button");
      await app.click(group);
      await app.until(
        () => window.e2e.titles().join() === "a,b,G 4,G 5,G 6",
        [],
        { label: "collapsed" },
      );
      await app.click(group);
      await app.until(
        () => window.e2e.titles().slice(0, 4).join() === "a,G 1,G 2,G 3",
      );
      equal(
        await app.run(
          () => !!window.e2e.scope("G 2").querySelector(".cm-content"),
        ),
        false,
        "G 2 stays collapsed",
      );
    },
    "a note being edited changes group only after focus leaves": async (
      app,
    ) => {
      await app.clickLine("G 1", "body of G1");
      await setStage(app, "G 1", "b");
      await sleep(250);
      equal(
        (await app.titles()).slice(0, 2),
        ["a", "G 1"],
        "held in its group",
      );
      equal(await app.run(() => window.e2e.focused("G 1")), true);
      await app.key("Escape");
      await app.until(
        () => window.e2e.titles().join() === "a,G 2,G 3,b,G 1,G 4,G 5,G 6",
        [],
        { label: "moved once" },
      );
    },
    "the last note of a group restores the group while it is edited": async (
      app,
    ) => {
      await setStage(app, "G 2", "b");
      await app.until(
        () => window.e2e.titles().slice(0, 3).join() === "a,G 3,b",
      );
      await app.clickLine("G 3", "body of G3");
      await setStage(app, "G 3", "c");
      await sleep(250);
      equal(
        (await app.titles()).slice(0, 3),
        ["a", "G 3", "b"],
        "group a is kept",
      );
      await app.key("Escape");
      await app.until(() => window.e2e.titles()[0] === "b");
      const titles = await app.titles();
      equal(titles.filter((t) => t === "G 3").length, 1);
    },
    "PageDown and PageUp skip groups and stop at both ends": async (app) => {
      await app.open("by status.base", { wait: ".cm-content" });
      const order = await app.run(async () => {
        const scroller = window.e2e.leaf().querySelector(".bases-view");
        const frame = () => new Promise(requestAnimationFrame);
        const found = [];
        for (let end = false; !end; scroller.scrollTop += 200) {
          for (let i = 0; i < 3; i++) await frame();
          for (const row of window.e2e.rows())
            found[row.dataset.index] = row.querySelector(
              ".bases-live-feed-entry-title",
            )?.textContent;
          end =
            scroller.scrollTop + scroller.clientHeight >=
            scroller.scrollHeight - 1;
        }
        scroller.scrollTop = 0;
        window.e2e.leaf().querySelector(".bases-live-feed-container").focus();
        return found.filter(Boolean);
      });
      equal(order.length, 66, "notes");
      await app.until(
        (first) =>
          window.e2e.leaf().querySelector(".bases-live-feed-sticky-header")
            .textContent === first,
        [order[0]],
        { label: "back at the top" },
      );
      const seen = [order[0]];
      for (let end = false; !end; ) {
        await app.key("PageDown");
        end = await app.run(async () => {
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
          const s = window.e2e.leaf().querySelector(".bases-view");
          return s.scrollTop + s.clientHeight >= s.scrollHeight - 1;
        });
        const title = await bar(app);
        // The last note can be taller than the viewport.
        if (title === seen[seen.length - 1]) break;
        if (!end) seen.push(title);
      }
      equal(seen, order.slice(0, seen.length), "one note at a time");
      ok(seen.length > 60, `stopped after ${seen.length}`);
      for (let i = 0; i < order.length; i++) {
        await app.key("PageUp");
        await app.run(async () => {
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        });
      }
      await app.until(
        () => window.e2e.leaf().querySelector(".bases-view").scrollTop === 0,
        [],
        { label: "top" },
      );
      equal(await bar(app), seen[0]);
      return { steps: seen.length };
    },
    "editors do not grow with the number of groups": async (app) => {
      const count = () =>
        app.run(() => [
          window.e2e.leaf().querySelectorAll(".cm-editor").length,
          window.e2e.rows().length,
        ]);
      await sleep(200);
      const few = await count();
      await app.open("by rank.base", { wait: ".cm-content" });
      await sleep(300);
      const many = await count();
      ok(
        many[0] <= many[1] && many[1] <= few[1] + 8,
        JSON.stringify([few, many]),
      );
      return { few, many };
    },
  },
);
