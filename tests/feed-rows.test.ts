import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyPin,
  buildRows,
  keepDomOrder,
  uniqueGroupIds,
} from "../src/model/feed-rows";

const options = {
  idOf: (file: string) => file,
  collapsedNotes: new Set<string>(),
  collapsedGroups: new Set<string>(),
};

function group(id: string, ...files: string[]) {
  return { id, label: id.toUpperCase(), files };
}

const pin = {
  file: "focused",
  groupId: "b",
  groupLabel: "B",
  groupIndex: 1,
  index: 1,
};

test("pinning undoes a sort within a group without mutating the source", () => {
  const groups = [group("a", "one"), group("b", "focused", "two", "three")];
  assert.deepEqual(applyPin(groups, pin), [
    group("a", "one"),
    group("b", "two", "focused", "three"),
  ]);
  assert.deepEqual(applyPin(groups, null), [
    group("a", "one"),
    group("b", "focused", "two", "three"),
  ]);
});

test("a pin moves the note back across groups and clamps its index", () => {
  const groups = [group("a", "focused", "one"), group("b", "two")];
  assert.deepEqual(applyPin(groups, { ...pin, index: 7 }), [
    group("a", "one"),
    group("b", "two", "focused"),
  ]);
});

test("a vanished group is restored in place and an emptied group disappears", () => {
  const groups = [group("a", "one"), group("c", "two"), group("d", "focused")];
  assert.deepEqual(applyPin(groups, pin), [
    group("a", "one"),
    group("b", "focused"),
    group("c", "two"),
  ]);
});

test("a group emptied by the pin does not shift the restored group", () => {
  const groups = [group("a", "focused"), group("c", "other")];
  assert.deepEqual(applyPin(groups, { ...pin, index: 0 }), [
    group("c", "other"),
    group("b", "focused"),
  ]);
});

test("filtering out the pinned file does not recreate it or its group", () => {
  assert.deepEqual(applyPin([group("a", "one")], pin), [group("a", "one")]);
  assert.deepEqual(applyPin([], pin), []);
});

test("ungrouped notes have no header, even if the empty group ID is collapsed", () => {
  const groups = [{ id: "", label: null, files: ["z", "a"] }];
  const rows = buildRows(groups, {
    ...options,
    collapsedGroups: new Set([""]),
    collapsedNotes: new Set(["z"]),
  });
  assert.deepEqual(
    rows.map((row) => row.key),
    ["n:z", "n:a"],
  );
  assert.deepEqual(rows[0], {
    kind: "note",
    key: "n:z",
    file: "z",
    groupId: "",
    indexInGroup: 0,
    depth: 0,
    root: "z",
    replyCount: 0,
    collapsed: true,
  });
  assert.equal(rows[1].collapsed, false);
});

test("the no-value group has a header and preserves individual collapse state", () => {
  const groups = [
    { id: "none", label: "No value", files: ["none", "other"] },
    group("b", "last"),
  ];
  const state = { ...options, collapsedNotes: new Set(["none"]) };
  const rows = buildRows(groups, {
    ...state,
    collapsedGroups: new Set(["none"]),
  });
  assert.deepEqual(
    rows.map((row) => row.key),
    ["g:none", "g:b", "n:last"],
  );
  assert.deepEqual(rows[0], {
    kind: "group",
    key: "g:none",
    groupId: "none",
    label: "No value",
    count: 2,
    collapsed: true,
  });

  const reopened = buildRows(groups, state);
  assert.deepEqual(
    reopened.map((row) => row.key),
    ["g:none", "n:none", "n:other", "g:b", "n:last"],
  );
  assert.equal(reopened[1].collapsed, true);
  assert.equal(reopened[2].collapsed, false);
});

test("thread rows retain original indexes and count replies even when hidden", () => {
  const groups = [group("a", "child", "nested", "root", "other")];
  const parents = new Map([
    ["child", "root"],
    ["nested", "child"],
  ]);
  const state = {
    ...options,
    parentOf: (file: string) => parents.get(file) ?? null,
  };
  const rows = buildRows(groups, state);
  assert.deepEqual(
    rows
      .filter((row) => row.kind === "note")
      .map((row) => [row.file, row.depth, row.indexInGroup, row.replyCount]),
    [
      ["root", 0, 2, 2],
      ["child", 1, 0, 0],
      ["nested", 1, 1, 0],
      ["other", 0, 3, 0],
    ],
  );

  const closed = buildRows(groups, {
    ...state,
    collapsedNotes: new Set(["root"]),
  });
  assert.deepEqual(
    closed.map((row) => row.key),
    ["g:a", "n:root", "n:other"],
  );
  assert.equal(closed[0].kind === "group" && closed[0].count, 4);
  assert.equal(closed[1].kind === "note" && closed[1].replyCount, 2);
});

test("a reply in another group stays visible as an independent note", () => {
  const rows = buildRows([group("a", "root"), group("b", "reply")], {
    ...options,
    parentOf: (file) => (file === "reply" ? "root" : null),
    collapsedNotes: new Set(["root"]),
  });
  assert.deepEqual(
    rows.map((row) => row.key),
    ["g:a", "n:root", "g:b", "n:reply"],
  );
  assert.equal(rows[1].kind === "note" && rows[1].replyCount, 0);
  assert.equal(rows[3].kind === "note" && rows[3].depth, 0);
});

test("DOM order preserves surviving nodes and anchors runs of new keys", () => {
  const previous = Object.freeze(["a", "gone", "b", "c"]);
  const next = Object.freeze([
    "start",
    "header",
    "c",
    "x",
    "y",
    "a",
    "z",
    "b",
    "end",
  ]);
  assert.deepEqual(keepDomOrder(previous, next), [
    "start",
    "header",
    "a",
    "z",
    "b",
    "end",
    "c",
    "x",
    "y",
  ]);
  assert.deepEqual(keepDomOrder(previous, ["c", "a"]), ["a", "c"]);
});

test("DOM order follows the new list when the surviving keys have not moved", () => {
  const previous = ["a", "b", "c"];
  for (const next of [[], ["x", "y"], ["a", "x", "c"], previous]) {
    assert.deepEqual(keepDomOrder(previous, next), next);
  }
});

test("group IDs count duplicates independently and avoid literal suffixes", () => {
  assert.deepEqual(uniqueGroupIds(["a", "b", "a", "a", "b"]), [
    "a",
    "b",
    "a#2",
    "a#3",
    "b#2",
  ]);
  assert.deepEqual(uniqueGroupIds(["a", "a", "a#2", "a#2", "a#2#2", "a"]), [
    "a",
    "a#3",
    "a#2",
    "a#2#3",
    "a#2#2",
    "a#4",
  ]);
});
