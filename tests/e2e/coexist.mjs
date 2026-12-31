import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const files = {};
for (let i = 0; i < 12; i++)
  files[`Note ${i}.md`] =
    `---\nrank: ${12 - i}\n---\nBody ${i}\n\n- [ ] item ${i}\n`;
const base = (type) =>
  `filters:\n  and:\n    - file.ext == "md"\n    - rank > 3\nviews:\n  - type: ${type}\n    name: Main\n    order:\n      - file.name\n      - rank\n    sort:\n      - property: rank\n        direction: ASC\n    showProperties: true\n`;
files["Old.base"] = base("feed");
files["New.base"] = base(VIEW);

await suite(
  "coexist",
  { files, plugins: ["feed-bases"] },
  {
    "both views are registered under their own names": async (app) => {
      const names = await app.run(() => {
        const views = window.app.internalPlugins
          .getEnabledPluginById("bases")
          .getRegistrations();
        return [views.feed?.name, views["bases-live-feed-view"]?.name];
      });
      equal(names, ["Feed", "Live Feed"]);
    },
    "a converted copy keeps filter, sort and options": async (app) => {
      const titles = (prefix) =>
        app.run(
          (prefix) =>
            [
              ...document.querySelectorAll(
                `.workspace-leaf.mod-active .${prefix}-entry-title`,
              ),
            ].map((e) => e.textContent),
          prefix,
        );
      await app.open("Old.base", { wait: ".bases-feed-list-item .cm-content" });
      const before = await titles("bases-feed");
      const propsBefore = await app.run(
        () =>
          !!document.querySelector(
            ".workspace-leaf.mod-active .show-properties",
          ),
      );
      await app.open("New.base", {
        wait: ".bases-live-feed-list-item .cm-content",
      });
      const after = await titles("bases-live-feed");
      const n = Math.min(before.length, after.length);
      ok(n >= 3, `too few rows: ${n}`);
      equal(after.slice(0, n), before.slice(0, n), "order");
      equal(before[0], "Note 8", "filter and sort");
      const propsAfter = await app.run(
        () =>
          !!document.querySelector(
            ".workspace-leaf.mod-active .show-properties",
          ),
      );
      equal([propsBefore, propsAfter], [true, true], "showProperties");
      return { rows: n };
    },
    "turning either plugin off leaves the other view working": async (app) => {
      const registered = () =>
        app.run(() =>
          Object.keys(
            window.app.internalPlugins
              .getEnabledPluginById("bases")
              .getRegistrations(),
          )
            .filter((id) => /feed/.test(id))
            .sort(),
        );
      await app.run(() => window.app.plugins.disablePlugin("feed-bases"));
      equal(await registered(), [VIEW]);
      await app.run(() => window.app.plugins.enablePlugin("feed-bases"));
      await app.run(() => window.app.plugins.disablePlugin("bases-live-feed"));
      equal(await registered(), ["feed"]);
      await app.open("Old.base", { wait: ".bases-feed-list-item .cm-content" });
      await app.run(() => window.app.plugins.enablePlugin("bases-live-feed"));
      equal(await registered(), [VIEW, "feed"]);
    },
    "a taken view ID is left alone with one notice": async (app) => {
      const result = await app.run(async (view) => {
        const { plugins } = window.app;
        await plugins.disablePlugin("bases-live-feed");
        const other = plugins.plugins["feed-bases"];
        const bases = window.app.internalPlugins.getEnabledPluginById("bases");
        const factory = () => null;
        other.registerBasesView(view, { name: "Other", icon: "x", factory });
        document.querySelectorAll(".notice").forEach((n) => n.remove());
        await plugins.enablePlugin("bases-live-feed");
        const notices = [...document.querySelectorAll(".notice")].map(
          (n) => n.textContent,
        );
        const during = bases.getRegistration(view)?.name;
        await plugins.disablePlugin("bases-live-feed");
        const after = bases.getRegistration(view)?.name;
        bases.deregisterView(view);
        await plugins.enablePlugin("bases-live-feed");
        return {
          notices,
          during,
          after,
          restored: bases.getRegistration(view)?.name,
        };
      }, VIEW);
      equal(
        [result.during, result.after, result.restored],
        ["Other", "Other", "Live Feed"],
      );
      equal(result.notices.length, 1, "notices");
    },
    "Bases turned off is explained once": async (app) => {
      const notices = await app.run(async () => {
        const { plugins, internalPlugins } = window.app;
        await plugins.disablePlugin("bases-live-feed");
        await internalPlugins.getPluginById("bases").disable();
        document.querySelectorAll(".notice").forEach((n) => n.remove());
        await plugins.enablePlugin("bases-live-feed");
        const texts = [...document.querySelectorAll(".notice")].map(
          (n) => n.textContent,
        );
        await plugins.disablePlugin("bases-live-feed");
        await internalPlugins.getPluginById("bases").enable();
        await plugins.enablePlugin("bases-live-feed");
        return texts;
      });
      equal(notices.length, 1);
      ok(/Bases core plugin/.test(notices[0]), notices[0]);
      await sleep(50);
    },
  },
);
