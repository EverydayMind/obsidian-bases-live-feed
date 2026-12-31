import assert from "node:assert/strict";
import { test } from "node:test";
import { planLineEdit } from "../src/integrations/tasks-transform";

test("unchanged lines produce no transaction, even for a blank line", () => {
  const cursor = { line: 1, ch: 0 };
  assert.equal(planLineEdit("- [ ] a", "- [ ] a", cursor, true), null);
  assert.equal(planLineEdit("", "", cursor, false), null);
});

test("a single-line toggle replaces only the line and keeps the column", () => {
  const before = "- [ ] 📝";
  const after = "- [x] 📝 ✅ 2026-02-03";
  const cursor = { line: 2, ch: 3 };
  assert.deepEqual(planLineEdit(before, after, cursor, false), {
    from: { line: 2, ch: 0 },
    to: { line: 2, ch: 8 },
    text: after,
    cursor: { line: 2, ch: 3 },
  });
});

test("removing a completion date clamps the cursor to the shorter line", () => {
  const before = "- [x] done ✅ 2026-02-03";
  const cursor = { line: 0, ch: before.length };
  assert.deepEqual(planLineEdit(before, "- [ ] done", cursor, true)?.cursor, {
    line: 0,
    ch: 10,
  });
});

test("recurrence puts the caret on the last inserted line", () => {
  const before = "- [ ] daily 🔁 every day";
  const after = before + "\n- [x] daily ✅ 2026-02-03";
  const cursor = { line: 4, ch: 7 };
  assert.deepEqual(planLineEdit(before, after, cursor, false), {
    from: { line: 4, ch: 0 },
    to: { line: 4, ch: before.length },
    text: after,
    cursor: { line: 5, ch: 7 },
  });
  assert.deepEqual(
    planLineEdit(before, after + "\nshort", cursor, true)?.cursor,
    {
      line: 6,
      ch: 5,
    },
  );
});

test("only a newly created checkbox moves the cursor to the end", () => {
  const cursor = { line: 0, ch: 1 };
  assert.deepEqual(planLineEdit("일", "- [ ] 일", cursor, false)?.cursor, {
    line: 0,
    ch: 7,
  });
  for (const prefix of ["- ", "* ", "+ ", "> 12. ", "  > 3) "]) {
    const before = prefix + "일";
    const after = prefix + "[ ] 일";
    assert.deepEqual(planLineEdit(before, after, cursor, true)?.cursor, {
      line: 0,
      ch: after.length,
    });
    const checked = prefix + "[x] 일";
    assert.deepEqual(
      planLineEdit(after, checked, cursor, true)?.cursor,
      cursor,
    );
  }
});

test("deleting the first or middle task takes the following newline", () => {
  for (const line of [0, 1]) {
    const cursor = { line, ch: 4 };
    assert.deepEqual(planLineEdit("- [x] a", "", cursor, false), {
      from: { line, ch: 0 },
      to: { line: line + 1, ch: 0 },
      text: "",
      cursor: { line, ch: 0 },
    });
  }
});

test("deleting the last or only task leaves an empty line", () => {
  for (const line of [2, 0]) {
    const cursor = { line, ch: 4 };
    assert.deepEqual(planLineEdit("- [x] a", "", cursor, true), {
      from: { line, ch: 0 },
      to: { line, ch: 7 },
      text: "",
      cursor: { line, ch: 0 },
    });
  }
});
