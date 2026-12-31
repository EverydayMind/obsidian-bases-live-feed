import assert from "node:assert/strict";
import { test } from "node:test";
import { nextClamped } from "../src/model/overflow";
import { uniqueTags } from "../src/model/tags";

test("missing metadata and notes with no tags produce no chips", () => {
  for (const tags of [null, undefined, []])
    assert.deepEqual(uniqueTags(tags), []);
});

test("frontmatter and inline tags retain their first spelling and order", () => {
  const tags = Object.freeze([
    "#Work/오늘",
    "#한글",
    "#work/오늘",
    "#Work",
    "#한글",
    "#WORK",
    "#work/내일",
  ]);
  assert.deepEqual(uniqueTags(tags), [
    "#Work/오늘",
    "#한글",
    "#Work",
    "#work/내일",
  ]);
});

test("disabling the height limit also releases an existing clamp", () => {
  for (const max of [0, -1]) {
    assert.equal(nextClamped(false, 1000, max), false);
    assert.equal(nextClamped(true, 1000, max), false);
  }
});

test("the clamp turns on above the upper threshold and off at the limit", () => {
  let clamped = false;
  const states = [319, 321, 344, 344.5, 344, 321, 320, 319].map((height) => {
    clamped = nextClamped(clamped, height, 320);
    return clamped;
  });
  assert.deepEqual(states, [
    false,
    false,
    false,
    true,
    true,
    true,
    false,
    false,
  ]);
  assert.equal(nextClamped(true, 479, 480), false);
  assert.equal(nextClamped(false, 505, 480), true);
});
