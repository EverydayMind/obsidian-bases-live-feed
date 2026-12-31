import { spawnSync } from "node:child_process";
import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const outdir = mkdtempSync(path.join(tmpdir(), "live-feed-test-"));
try {
  await esbuild.build({
    entryPoints: globSync("tests/**/*.test.ts"),
    bundle: true,
    platform: "node",
    format: "esm",
    outdir,
    outExtension: { ".js": ".mjs" },
    sourcemap: "inline",
    alias: { obsidian: path.resolve("tests/obsidian-stub.ts") },
  });
  const files = globSync("**/*.test.mjs", { cwd: outdir }).map((file) =>
    path.join(outdir, file),
  );
  process.exitCode =
    spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" })
      .status ?? 1;
} finally {
  rmSync(outdir, { recursive: true, force: true });
}
