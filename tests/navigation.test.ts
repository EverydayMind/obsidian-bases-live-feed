import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRows } from "../src/model/feed-rows";
import { currentNoteIndex, nextNoteIndex } from "../src/model/navigation";

const rows = buildRows(
  [
    { id: "a", label: "A", files: ["one", "two"] },
    { id: "b", label: "B", files: ["hidden"] },
    { id: "c", label: "C", files: ["three"] },
  ],
  {
    idOf: (file) => file,
    collapsedNotes: new Set(),
    collapsedGroups: new Set(["b"]),
  },
);
// 0: A, 1: one, 2: two, 3: B (collapsed), 4: C, 5: three

test("a group row at the top stands for the note below it", () => {
  assert.equal(currentNoteIndex(rows, 0), 1);
  assert.equal(nextNoteIndex(rows, 0, 1), 2, "the first press must move on");
  assert.equal(nextNoteIndex(rows, 4, -1), 2);
});

test("moving skips group rows and stops at both ends", () => {
  assert.equal(nextNoteIndex(rows, 2, 1), 5);
  assert.equal(nextNoteIndex(rows, 5, -1), 2);
  assert.equal(nextNoteIndex(rows, 5, 1), null);
  assert.equal(nextNoteIndex(rows, 1, -1), null);
});

test("a trailing group row falls back to the last note above it", () => {
  assert.equal(currentNoteIndex(rows.slice(0, 4), 3), 2);
  assert.equal(currentNoteIndex(rows.slice(3, 4), 0), null);
  assert.equal(nextNoteIndex([], 0, 1), null);
});
