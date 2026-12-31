// Compares this build with Feed Bases 0.3.0 (E2E_PLUGINS_DIR/feed-bases) in one
// Obsidian, taking turns so that both see the same conditions.
// node tests/e2e/measure.mjs [notes] [rounds]
import { fixtureFiles } from "../../scripts/generate-fixture-vault.mjs";
import { sleep, start } from "./harness.mjs";

const notes = Number(process.argv[2] ?? 1000);
const ROUNDS = Number(process.argv[3] ?? 5);
const files = fixtureFiles({ notes, seed: 1 });
files["Old.base"] = files["Feed.base"].replace("bases-live-feed-view", "feed");
const builds = { "0.3.0": "Old.base", new: "Feed.base" };
const median = (values) =>
  values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Runs in the page: opens the view, scrolls 100 frames and stops 10 times. */
async function measure(file) {
  const { workspace, vault } = window.app;
  const frame = () => new Promise(requestAnimationFrame);
  const leaf = workspace.getLeaf();
  await leaf.setViewState({ type: "empty" });
  await new Promise((r) => setTimeout(r, 200));
  const opened = performance.now();
  void leaf.openFile(vault.getFileByPath(file));
  while (!leaf.view.containerEl.querySelector(".cm-editor")) await frame();
  const firstEditor = performance.now() - opened;
  await new Promise((r) => setTimeout(r, 300));

  const scroller = leaf.view.containerEl.querySelector(".bases-view");
  const gaps = [];
  let last = await frame();
  for (let i = 0; i < 100; i++) {
    scroller.scrollTop += 300;
    const now = await frame();
    gaps.push(now - last);
    last = now;
  }
  const scroll = gaps.reduce((sum, gap) => sum + gap);
  gaps.sort((a, b) => a - b);
  const editors = [];
  for (let i = 0; i < 10; i++) {
    scroller.scrollTop = (scroller.scrollHeight * i) / 10;
    await new Promise((r) => setTimeout(r, 120));
    editors.push(scroller.querySelectorAll(".cm-editor").length);
  }

  return {
    firstEditor,
    scroll,
    // Jumps by whole frames, so compare the total time as well.
    frameP95: gaps[94],
    editors: Math.max(...editors),
  };
}

/** Milliseconds of work on the main thread for one onDataUpdated(). */
async function measureUpdate(app) {
  // The browser's own count also includes rendering in later tasks.
  const work = async (update) => {
    const read = async () =>
      (await app.send("Performance.getMetrics")).metrics.find(
        (m) => m.name === "TaskDuration",
      ).value;
    const before = await read();
    await app.run(async (update) => {
      const { view } = window.app.workspace.getLeaf().view.controller;
      for (let i = 0; i < 12; i++) {
        if (update) view.onDataUpdated();
        await new Promise((r) => setTimeout(r, 25));
      }
    }, update);
    return ((await read()) - before) * 1000;
  };
  const idle = await work(false);
  return ((await work(true)) - idle) / 12;
}

const app = await start({ files, plugins: ["feed-bases"] });
try {
  await app.send("Performance.enable");
  await sleep(1000);
  const seen = { "0.3.0": [], new: [] };
  for (let round = 0; round <= ROUNDS; round++)
    for (const [build, file] of Object.entries(builds)) {
      const result = await app.run(measure, file);
      result.update = await measureUpdate(app);
      if (round > 0) seen[build].push(result); // The first round warms up.
    }
  const extra = {};
  for (const file of ["Grouped.base", "Threads.base", "Reading.base"]) {
    await app.open(file, { wait: ".cm-editor, .markdown-preview-view" });
    await sleep(500);
    extra[file] = Math.round((await measureUpdate(app)) * 10) / 10;
  }
  console.log(`${notes} notes, median of ${ROUNDS} rounds`);
  for (const key of [
    "firstEditor",
    "scroll",
    "frameP95",
    "editors",
    "update",
  ]) {
    const [before, after] = Object.values(seen).map((runs) =>
      median(runs.map((run) => run[key])),
    );
    console.log(
      `  ${key}: ${before.toFixed(1)} -> ${after.toFixed(1)} (${(((after - before) / before) * 100).toFixed(0)}%)  ${JSON.stringify(Object.values(seen).map((runs) => runs.map((run) => Math.round(run[key] * 10) / 10)))}`,
    );
  }
  console.log(`  one update, ms: ${JSON.stringify(extra)}`);
} finally {
  await app.stop();
}
