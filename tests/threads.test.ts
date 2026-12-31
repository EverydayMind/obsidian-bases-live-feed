import assert from "node:assert/strict";
import { test } from "node:test";
import { flattenThreads } from "../src/model/threads";

function threads(files: string[], parents: Record<string, string>) {
  return flattenThreads(files, (file) => parents[file] ?? null);
}

test("roots and their replies keep Bases order even when replies sort first", () => {
  const rows = threads(["C", "D", "E", "B", "A"], { B: "A", C: "B", D: "E" });
  assert.deepEqual(rows, [
    { file: "E", depth: 0, root: "E" },
    { file: "D", depth: 1, root: "E" },
    { file: "A", depth: 0, root: "A" },
    { file: "C", depth: 1, root: "A" },
    { file: "B", depth: 1, root: "A" },
  ]);
});

test("a filtered or deleted parent leaves a new local root", () => {
  const rows = threads(["B", "C"], { B: "missing", C: "B" });
  assert.deepEqual(rows, [
    { file: "B", depth: 0, root: "B" },
    { file: "C", depth: 1, root: "B" },
  ]);
});

test("self-references are independent notes that can still have replies", () => {
  assert.deepEqual(threads(["B", "A"], { A: "A", B: "A" }), [
    { file: "A", depth: 0, root: "A" },
    { file: "B", depth: 1, root: "A" },
  ]);
});

test("a cycle and all paths leading into it stay independent", () => {
  const parents = { A: "B", B: "A", C: "B", D: "C", E: "A" };
  for (const files of [
    ["A", "B"],
    ["D", "A", "B", "C", "E"],
    ["B", "A", "E", "C", "D"],
  ]) {
    assert.deepEqual(
      threads(files, parents),
      files.map((file) => ({ file, depth: 0, root: file })),
    );
  }
});

test("a 20,000-link chain starting at the deepest reply stays one level deep", () => {
  const files = Array.from({ length: 20_001 }, (_, i) => 20_001 - i);
  const rows = flattenThreads(files, (file) => (file === 1 ? null : file - 1));
  assert.equal(rows.length, files.length);
  assert.deepEqual(rows[0], { file: 1, depth: 0, root: 1 });
  for (let i = 1; i < rows.length; i++) {
    assert.equal(rows[i].file, files[i - 1]);
    assert.equal(rows[i].depth, 1);
    assert.equal(rows[i].root, 1);
  }
});

test("random parent graphs return each input exactly once", () => {
  // Seed the generator so a failing graph is reproducible.
  let seed = 314159;
  function pick(size: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * size);
  }

  for (let trial = 0; trial < 100; trial++) {
    const files = Array.from({ length: pick(120) }, (_, i) => ({ id: i }));
    const choices = [...files, { id: -1 }, null];
    const parents = files.map(() => choices[pick(choices.length)]);
    const remaining = new Set(files);
    const rows = flattenThreads(files, (file) => parents[file.id]);
    let root;
    for (const row of rows) {
      assert.ok(remaining.delete(row.file), "unexpected or repeated file");
      if (row.depth === 0) root = row.file;
      assert.equal(row.root, root);
    }
    assert.equal(remaining.size, 0);
  }
});
