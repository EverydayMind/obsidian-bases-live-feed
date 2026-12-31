import { fixtureFiles } from "../../scripts/generate-fixture-vault.mjs";
import { equal, ok, sleep, suite } from "./harness.mjs";

const files = fixtureFiles({ notes: 40, seed: 2 });
files["First.md"] = "start\n";

/** Live objects after garbage collection, without counters in the plugin. */
async function census(app) {
  for (let i = 0; i < 3; i++) {
    await app.send("HeapProfiler.collectGarbage");
    await sleep(100);
  }
  const count = async (expression) => {
    const { result } = await app.send("Runtime.evaluate", { expression });
    const { objects } = await app.send("Runtime.queryObjects", {
      prototypeObjectId: result.objectId,
    });
    const { result: length } = await app.send("Runtime.callFunctionOn", {
      objectId: objects.objectId,
      functionDeclaration: "function () { return this.length; }",
      returnByValue: true,
    });
    await app.send("Runtime.releaseObject", { objectId: objects.objectId });
    return length.value;
  };
  await app.send("Performance.enable");
  const { metrics } = await app.send("Performance.getMetrics");
  const metric = (name) => metrics.find((m) => m.name === name).value;
  return {
    editors: await count("window.protos.editor"),
    embeds: await count("window.protos.embed"),
    observers: await count("ResizeObserver.prototype"),
    listeners: metric("JSEventListeners"),
    nodes: metric("Nodes"),
  };
}
const closeView = (app) =>
  app.run(() => window.app.workspace.getLeaf().setViewState({ type: "empty" }));
const use = async (app, base) => {
  await app.open(base, { wait: ".cm-content, .markdown-preview-view" });
  await app.run(async () => {
    const scroller = window.e2e.leaf().querySelector(".bases-view");
    for (let i = 0; i < 6; i++) {
      scroller.scrollTop += 500;
      await new Promise(requestAnimationFrame);
    }
  });
};

await suite(
  "lifetime",
  { files },
  {
    "opening and closing views leaves nothing behind": async (app) => {
      await app.open("Feed.base", { wait: ".cm-content" });
      await app.clickLine("First", "start");
      await app.until(() => !!window.app.workspace.activeEditor?.editMode);
      await app.run(() => {
        const { activeEditor } = window.app.workspace;
        window.protos = {
          editor: Object.getPrototypeOf(activeEditor.editMode.cm),
          embed: Object.getPrototypeOf(activeEditor),
        };
      });
      const bases = [
        "Feed.base",
        "Grouped.base",
        "Threads.base",
        "Reading.base",
      ];
      const round = async () => {
        for (const base of bases) await use(app, base);
        await closeView(app);
        await sleep(150);
      };
      for (let i = 0; i < 2; i++) await round();
      const before = await census(app);
      for (let i = 0; i < 10; i++) await round();
      const after = await census(app);
      equal(
        [after.editors, after.embeds, after.observers],
        [before.editors, before.embeds, before.observers],
        "live objects",
      );
      ok(
        after.listeners - before.listeners < 20 &&
          after.nodes - before.nodes < 200,
        JSON.stringify([before, after]),
      );
      return { before, after };
    },
    "turning the plugin off and on leaves nothing behind": async (app) => {
      const round = async () => {
        await app.open("Feed.base", { wait: ".cm-content" });
        await app.run(() =>
          window.app.plugins.disablePlugin("bases-live-feed"),
        );
        ok(
          /Reopen this base/.test(
            await app.run(
              () =>
                window.e2e.leaf().querySelector(".bases-live-feed-empty")
                  ?.textContent ?? "",
            ),
          ),
          "message",
        );
        equal(
          await app.run(
            () =>
              document.querySelectorAll(".bases-live-feed-container").length,
          ),
          0,
        );
        await closeView(app);
        await app.run(() => window.app.plugins.enablePlugin("bases-live-feed"));
        await sleep(80);
      };
      for (let i = 0; i < 2; i++) await round();
      const before = await census(app);
      for (let i = 0; i < 10; i++) await round();
      const after = await census(app);
      equal(
        [after.editors, after.embeds, after.observers],
        [before.editors, before.embeds, before.observers],
        "live objects",
      );
      // React keeps the listeners of its last root element for each time that
      // the plugin was loaded, but not the view, the notes or the editors.
      ok(
        after.listeners - before.listeners < 10 * 150 &&
          after.nodes - before.nodes < 200,
        JSON.stringify([before, after]),
      );
      return { before, after };
    },
    "moving a tab to its own window keeps text and works there": async (
      app,
    ) => {
      await app.open("Feed.base", { wait: ".cm-content" });
      await app.clickLine("First", "start");
      await app.type("moved ");
      await app.run(
        () =>
          void window.app.workspace.moveLeafToPopout(
            window.app.workspace.activeLeaf,
          ),
      );
      const popout = await app.popout();
      await popout.until(
        () =>
          !!window.e2e.view("First")?.state.doc.toString().includes("moved "),
        [],
        { label: "text in the new window" },
      );
      await popout.clickLine("First", "moved");
      await popout.type("again ");
      await popout.key("Escape");
      await app.until(
        () =>
          window.app.vault.adapter
            .read("First.md")
            .then((t) => t.includes("again ")),
        [],
        { label: "saved" },
      );
      await popout.click(await popout.at(".bases-live-feed-mode"));
      await popout.until(
        () =>
          !window.e2e.leaf().querySelector(".cm-editor") &&
          !!window.e2e.leaf().querySelector(".markdown-preview-view"),
        [],
        { label: "reading" },
      );
      popout.close();
    },
  },
);
