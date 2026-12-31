// Runs the suites against the built plugin, four at a time.
// node tests/e2e/run.mjs            all suites
// node tests/e2e/run.mjs fold tasks only these
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

const dir = import.meta.dirname;
const named = process.argv.slice(2);
const queue = readdirSync(dir)
  .filter(
    (f) =>
      f.endsWith(".mjs") &&
      !["harness.mjs", "run.mjs", "measure.mjs"].includes(f),
  )
  .map((f) => f.slice(0, -4))
  .filter((name) => !named.length || named.includes(name))
  // The longest suite first, so that it does not run alone at the end.
  .sort((a, b) => Number(b === "reading") - Number(a === "reading"));
const failed = [];

const run = (name) =>
  new Promise((resolve) => {
    const began = Date.now();
    const child = spawn(process.execPath, [path.join(dir, `${name}.mjs`)]);
    let output = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      if (code) failed.push(name);
      console.log(
        `${output.trimEnd()}\n     ${name}: ${Math.round((Date.now() - began) / 1000)} s`,
      );
      resolve();
    });
  });
const lane = async () => {
  for (let name; (name = queue.shift()); ) await run(name);
};
await Promise.all([lane(), lane(), lane(), lane()]);
if (failed.length) console.log(`Failed: ${failed.join(", ")}`);
process.exitCode = failed.length ? 1 : 0;
