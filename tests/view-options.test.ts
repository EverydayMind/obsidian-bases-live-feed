import assert from "node:assert/strict";
import { test } from "node:test";
import { readViewOptions, viewOptions } from "../src/view-options";

const read = (values: Record<string, unknown>) =>
  readViewOptions((key) => values[key]);

test("missing values use the declared defaults", () => {
  const declared: Record<string, unknown> = {};
  for (const option of viewOptions())
    if ("key" in option) declared[option.key] = option.default;
  assert.deepEqual(read({}), read(declared));
  assert.deepEqual(Object.keys(read({})).sort(), Object.keys(declared).sort());
});

test("only a real true turns a toggle on", () => {
  const toggles = [
    "showCreated",
    "showModified",
    "showTags",
    "enableThreads",
    "showProperties",
    "displayAsCards",
  ] as const;
  for (const key of toggles) {
    for (const value of ["true", 1, null, {}, []])
      assert.equal(read({ [key]: value })[key], false);
    assert.equal(read({ [key]: true })[key], true);
  }
});

test("unknown dropdown values fall back, and YAML numbers are accepted", () => {
  for (const value of ["source", "", null, true, ["reading"], {}])
    assert.equal(read({ displayMode: value }).displayMode, "live");
  assert.equal(read({ displayMode: "reading" }).displayMode, "reading");
  for (const value of ["100", -320, "480px", "toString", NaN, null, [320, 1]])
    assert.equal(read({ readingMaxHeight: value }).readingMaxHeight, 0);
  assert.equal(read({ readingMaxHeight: "720" }).readingMaxHeight, 720);
  assert.equal(read({ readingMaxHeight: 480 }).readingMaxHeight, 480);
});
