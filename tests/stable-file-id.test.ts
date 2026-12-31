import assert from "node:assert/strict";
import { test } from "node:test";
import { getStableFileId } from "../src/model/stable-file-id";

test("a rename or move keeps the file's ID and its collapse state", () => {
  const file = { path: "Inbox/First.md" };
  const id = getStableFileId(file);
  assert.equal(typeof id, "string");
  const collapsed = new Set([id]);
  file.path = "Archive/Renamed.md";
  assert.ok(collapsed.has(getStableFileId(file)));
  assert.ok(!collapsed.has(getStableFileId({ path: "Inbox/First.md" })));
});

test("recreating a file at the same path gives it a fresh ID", () => {
  const first = Object.freeze({ path: "Note.md" });
  const second = Object.freeze({ path: first.path });
  const id = getStableFileId(first);
  assert.notEqual(getStableFileId(second), id);
  assert.equal(getStableFileId(first), id);
});
