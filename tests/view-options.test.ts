import assert from "node:assert/strict";
import { test } from "node:test";
import { readViewOptions, viewOptions } from "../src/view-options";

const read = (values: Record<string, unknown>) =>
  readViewOptions((key) => values[key]);

test("missing values use the declared defaults", () => {
  const declared = Object.fromEntries(
    viewOptions().map((option) =>
      "key" in option ? [option.key, option.default] : [],
    ),
  );
  assert.deepEqual(read({}), read(declared));
});

test("only a real true turns a toggle on", () => {
  for (const value of ["true", 1, null, {}, []])
    assert.equal(read({ showProperties: value }).showProperties, false);
  assert.equal(read({ showProperties: true }).showProperties, true);
});
