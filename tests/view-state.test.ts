import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_VIEW_STATE, keepNotes, toggled } from "../src/view-state";

test("toggling returns a new set and never changes the shared empty state", () => {
  const once = toggled(EMPTY_VIEW_STATE.collapsedNotes, "a");
  assert.deepEqual([...once], ["a"]);
  assert.deepEqual([...toggled(once, "a")], []);
  assert.equal(EMPTY_VIEW_STATE.collapsedNotes.size, 0);
});

test("notes that left the results are forgotten, groups are not", () => {
  const state = {
    collapsedNotes: new Set(["a", "b"]),
    collapsedGroups: new Set(["string:x"]),
    expandedBodies: new Set(["b", "c"]),
  };
  const next = keepNotes(state, () => new Set(["a", "c"]));
  assert.deepEqual([...next.collapsedNotes], ["a"]);
  assert.deepEqual([...next.expandedBodies], ["c"]);
  assert.deepEqual([...next.collapsedGroups], ["string:x"]);
});

test("an unchanged state keeps its identity and skips the scan when empty", () => {
  const state = { ...EMPTY_VIEW_STATE, collapsedNotes: new Set(["a"]) };
  assert.equal(
    keepNotes(state, () => new Set(["a", "b"])),
    state,
  );
  assert.equal(
    keepNotes(EMPTY_VIEW_STATE, () => assert.fail("must not scan")),
    EMPTY_VIEW_STATE,
  );
});
