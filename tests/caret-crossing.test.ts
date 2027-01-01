import assert from "node:assert/strict";
import { test } from "node:test";
import { CaretCrossing, Departure } from "../src/caret-crossing";
import { buildRows } from "../src/model/feed-rows";
import { nextOpenNoteIndex } from "../src/model/navigation";

const rows = buildRows(
  [
    { id: "a", label: "A", files: ["one", "folded", "two"] },
    { id: "b", label: "B", files: ["hidden"] },
    { id: "c", label: "C", files: ["three"] },
  ],
  {
    idOf: (file) => file,
    collapsedNotes: new Set(["folded"]),
    collapsedGroups: new Set(["b"]),
  },
);
// 0: A, 1: one, 2: folded, 3: two, 4: B (collapsed), 5: C, 6: three

function setUp() {
  const mounted: (string | null)[] = [];
  const entered: string[] = [];
  const crossing = new CaretCrossing((key) => mounted.push(key));
  crossing.setRows(rows);
  const add = (key: string, loading = false, editable = true) => {
    const note = {
      loading,
      enter: () => {
        if (editable) entered.push(key);
        return editable;
      },
    };
    return { note, remove: crossing.add(key, note) };
  };
  return { crossing, mounted, entered, add };
}
const move = (direction: 1 | -1, isCurrent = () => true): Departure => ({
  direction,
  column: 0,
  isCurrent,
});

test("groups and collapsed notes are skipped", () => {
  assert.equal(nextOpenNoteIndex(rows, 1, 1), 3);
  assert.equal(nextOpenNoteIndex(rows, 3, 1), 6);
  assert.equal(nextOpenNoteIndex(rows, 6, -1), 3);
  assert.equal(nextOpenNoteIndex(rows, 3, -1), 1);
  assert.equal(nextOpenNoteIndex(rows, 1, -1), null);
  assert.equal(nextOpenNoteIndex(rows, 6, 1), null);
});

test("the caret stays at both ends of the feed", () => {
  const { crossing, entered, add } = setUp();
  add("n:one");
  add("n:three");
  assert.equal(crossing.leave("n:one", move(-1)), false);
  assert.equal(crossing.leave("n:three", move(1)), false);
  assert.equal(crossing.leave("n:gone", move(1)), false);
  assert.deepEqual(entered, []);
});

test("a row that does not exist yet is created and entered once loaded", () => {
  const { crossing, mounted, entered, add } = setUp();
  assert.equal(crossing.leave("n:two", move(1)), true);
  assert.equal(mounted.at(-1), "n:three");
  const { note } = add("n:three", true);
  assert.equal(crossing.leave("n:two", move(1)), true, "a repeated key waits");
  crossing.loaded("n:one");
  assert.deepEqual(entered, []);
  note.loading = false;
  crossing.loaded("n:three");
  crossing.loaded("n:three");
  assert.deepEqual(entered, ["n:three"]);
  assert.equal(mounted.at(-1), null);
});

test("typing while the next note loads keeps the caret", () => {
  const { crossing, mounted, entered, add } = setUp();
  const { note } = add("n:two", true);
  let current = true;
  crossing.leave(
    "n:one",
    move(1, () => current),
  );
  current = false;
  note.loading = false;
  crossing.loaded("n:two");
  assert.deepEqual(entered, []);
  assert.equal(mounted.at(-1), null);
});

test("a note that cannot be edited is skipped", () => {
  const { crossing, entered, add } = setUp();
  const { note } = add("n:two", true, false);
  add("n:three");
  assert.equal(crossing.leave("n:one", move(1)), true);
  note.loading = false;
  crossing.loaded("n:two");
  assert.deepEqual(entered, ["n:three"]);
});

test("removing an old note does not remove its replacement", () => {
  const { crossing, entered, add } = setUp();
  const { remove } = add("n:two");
  add("n:two");
  remove();
  crossing.leave("n:one", move(1));
  assert.deepEqual(entered, ["n:two"]);
});

test("notes without an editor are tried once, also if they are removed", () => {
  const { crossing, mounted, entered, add } = setUp();
  crossing.leave("n:one", move(1));
  // The list only keeps the row that the caret waits for.
  const two = add("n:two", true, false);
  two.note.loading = false;
  crossing.loaded("n:two");
  assert.equal(mounted.at(-1), "n:three");
  two.remove();
  add("n:three");
  crossing.loaded("n:three");
  assert.deepEqual(entered, ["n:three"]);
  assert.equal(mounted.at(-1), null);
});

test("without an editor up to the end, the next key press is not consumed", () => {
  const { crossing, add } = setUp();
  assert.equal(crossing.leave("n:two", move(1)), true);
  const { remove } = add("n:three", false, false);
  crossing.loaded("n:three");
  remove();
  assert.equal(crossing.leave("n:two", move(1)), false);
});

test("a note that leaves the feed is not waited for", () => {
  const { crossing, mounted, entered, add } = setUp();
  crossing.leave("n:two", move(1));
  crossing.setRows(rows.slice(0, 5));
  assert.equal(mounted.at(-1), null);
  crossing.setRows(rows);
  add("n:three");
  crossing.loaded("n:three");
  assert.deepEqual(entered, []);
});
