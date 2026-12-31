import assert from "node:assert/strict";
import { test } from "node:test";
import {
  candidateNames,
  hasUnlinkableChars,
  replyBaseName,
  replyContent,
  sanitizeBaseName,
} from "../src/model/reply";

const now = new Date(2026, 0, 2, 3, 4, 5);
const suffix = " - Reply 20260102-030405";

test("the timestamp uses local calendar fields and a 24-hour clock", () => {
  assert.equal(replyBaseName("원문", now), "원문" + suffix);
  assert.equal(
    replyBaseName("Late", new Date(2024, 11, 31, 23, 59, 8)),
    "Late - Reply 20241231-235908",
  );
});

test("both name sources replace each forbidden character with a space", () => {
  for (const char of '\\/:*?"<>|#^[]\0\t\n\r\x1f\x7f\u0085') {
    const name = "한" + char + "글";
    assert.equal(sanitizeBaseName(name), "한 글");
    assert.equal(replyBaseName(name, now), "한 글" + suffix);
  }
  const name = ' . ..  "Draft"  .. v1.2 / # notes . . ';
  assert.equal(sanitizeBaseName(name), "Draft .. v1.2 notes");
  assert.equal(replyBaseName(name, now), "Draft .. v1.2 notes" + suffix);
});

test("only generated names fall back to Note after cleaning", () => {
  for (const name of ["", " .. . ", " /#^^[]?* "]) {
    assert.equal(sanitizeBaseName(name), "");
    assert.equal(replyBaseName(name, now), "Note" + suffix);
  }
});

test("device names are escaped only when still reserved after adding the suffix", () => {
  for (const name of [
    "CON",
    "prn",
    "AUX",
    "NuL",
    "COM1",
    "com9",
    "Lpt2",
    "LPT¹",
  ]) {
    assert.equal(sanitizeBaseName(" ." + name + " ."), name + "_");
    assert.equal(replyBaseName(name, now), name + suffix);
  }
  assert.equal(sanitizeBaseName("con.txt"), "con_.txt");
  assert.equal(replyBaseName("aux.log", now), "aux_.log" + suffix);
  for (const name of ["Console", "NUL file", "COM10", "LPT0"]) {
    assert.equal(sanitizeBaseName(name), name);
  }
});

test("device name escaping survives truncation and respects the byte limit", () => {
  const oversized = "e" + "\u0301".repeat(100);
  assert.equal(sanitizeBaseName("CON" + oversized), "CON_");
  assert.equal(
    sanitizeBaseName("AUX." + "x".repeat(190)),
    "AUX_." + "x".repeat(189),
  );
});

test("names leave space for the last numbered candidate and extension", () => {
  const prefix = "한".repeat(56) + "ab";
  const generated = replyBaseName(prefix + "다", now);
  assert.equal(generated, prefix + suffix);
  const typed = sanitizeBaseName("한".repeat(64) + "ab다");
  assert.equal(typed, "한".repeat(64) + "ab");
  for (const base of [generated, typed]) {
    const last = candidateNames(base, 99)[98];
    assert.equal(last, base + " 99");
    assert.equal(Buffer.byteLength(last + ".md", "utf8"), 200);
  }
});

test("truncation keeps whole emoji, combining sequences and Hangul syllables", () => {
  for (const [cluster, available] of [
    ["🌍", 3],
    ["e\u0301", 1],
    ["👩🏽‍💻", 8],
    ["🇰🇷", 4],
    ["\u1112\u1161\u11ab", 6],
  ] as const) {
    const prefix = "a".repeat(170 - available);
    assert.equal(replyBaseName(prefix + cluster, now), prefix + suffix);
    const typed = "a".repeat(194 - available);
    assert.equal(sanitizeBaseName(typed + cluster), typed);
  }
  const fits = "a".repeat(166) + "🌍";
  assert.equal(replyBaseName(fits + "more", now), fits + suffix);
  const huge = "e" + "\u0301".repeat(100);
  assert.equal(replyBaseName(huge, now), "Note" + suffix);
  assert.equal(sanitizeBaseName(huge), "");
});

test("truncation cannot leave a trailing space or dot in the parent", () => {
  const prefix = "a".repeat(168);
  assert.equal(replyBaseName(prefix + ". 한글", now), prefix + suffix);
});

test("collision candidates start unnumbered and respect the attempt limit", () => {
  assert.deepEqual(candidateNames("Reply", 0), []);
  assert.deepEqual(candidateNames("Reply", 1), ["Reply"]);
  assert.deepEqual(candidateNames("Reply", 3), ["Reply", "Reply 2", "Reply 3"]);
});

test("wiki-link delimiters in any path component prevent a parent link", () => {
  for (const char of "#^|[]") {
    assert.ok(hasUnlinkableChars("folder" + char + "/note.md"));
    assert.ok(hasUnlinkableChars("folder/no" + char + "te.md"));
  }
  assert.equal(hasUnlinkableChars('메모/"오늘" (1).md'), false);
});

test("reply content preserves serialized YAML and Markdown whitespace", () => {
  const yaml = 'live_feed_parent: "[[폴더/원문]]"\ntags:\n  - 답글';
  const body = "  Indent  \n\nNext  ";
  for (const ending of ["", "\n", "\n\n", "\r\n\r\n"]) {
    assert.equal(
      replyContent(yaml + ending, body + ending),
      '---\nlive_feed_parent: "[[폴더/원문]]"\ntags:\n  - 답글\n---\n  Indent  \n\nNext  \n',
    );
  }
});

test("an empty body ends at the closing delimiter", () => {
  assert.equal(replyContent("a: b\n", ""), "---\na: b\n---\n");
  assert.equal(replyContent("a: b", "\n\n"), "---\na: b\n---\n\n");
});
