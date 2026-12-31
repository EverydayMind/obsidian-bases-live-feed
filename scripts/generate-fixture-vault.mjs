import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { crc32, deflateSync } from "node:zlib";

const VIEW_TYPE = "bases-live-feed-view";
const BASE_MTIME_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const MTIME_STEP_MS = 1800 * 1000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const STATUSES = ["todo", "in-progress", "review", "done"];

const DUE_DATES = [
  "2026-01-05",
  "2026-01-12",
  "2026-01-15",
  "2026-01-22",
  "2026-02-01",
  "2026-02-10",
  "2026-02-18",
  "2026-02-27",
  "2026-03-06",
  "2026-03-15",
  "2026-03-24",
  "2026-03-31",
];

const TOPICS = [
  "obsidian",
  "bases",
  "feed",
  "tasks",
  "performance",
  "korean",
  "notes",
  "workflow",
];

const TAG_CASE_PAIRS = [
  ["Project/Alpha", "project/alpha"],
  ["Feed/Live", "feed/live"],
  ["Review/Weekly", "review/weekly"],
  ["Dev/Obsidian/Bases", "dev/obsidian/bases"],
];

const NESTED_AND_KOREAN_TAGS = [
  "업무/회의",
  "업무/계획",
  "메모/아이디어",
  "개인/독서",
  "work/review",
  "notes/archive",
  "일기",
  "정리/주간",
];

const IMAGE_SPECS = [
  { file: "assets/image-1.png", color: [74, 124, 181] },
  { file: "assets/image-2.png", color: [92, 158, 122] },
  { file: "assets/image-3.png", color: [212, 154, 82] },
  { file: "assets/image-4.png", color: [186, 104, 120] },
];

const PARAGRAPHS = [
  "Live preview cards should stay responsive while scrolling across mixed note lengths and embedded blocks.",
  "회의 안건을 정리하고 다음 주 일정과 우선순위를 다시 확인했다.",
  "Virtualization keeps only the visible cards, overscan neighbors, and the focused editor mounted.",
  "긴 본문에서도 스크롤 위치와 편집기 포커스가 흔들리지 않는지 점검한다.",
  "Checking a task inside the feed updates the markdown file without disturbing unrelated notes.",
  "한글 입력과 영문 메모가 섞인 문서에서도 줄바꿈과 높이가 자연스럽게 계산되어야 한다.",
  "Grouped views preserve the Bases group order and collapse sections without losing individual note state.",
  "속성 변경이나 외부 편집 이후에도 메타데이터와 태그 표시가 일관되게 유지된다.",
];

const TASK_ITEMS = [
  "Review feed scroll stability",
  "Update weekly notes summary",
  "Check reading mode height cap",
  "Verify grouped view counts",
  "회의록 정리 및 공유",
  "다음 배포 점검 항목 확인",
];

const CODE_SNIPPETS = [
  "```ts\nexport function clampHeight(height: number, max: number): number {\n  return max > 0 ? Math.min(height, max) : height;\n}\n```",
  '```json\n{\n  "displayMode": "reading",\n  "readingMaxHeight": "480",\n  "enableThreads": true\n}\n```',
  "```yaml\ngroupBy:\n  property: note.status\n  direction: ASC\n```",
];

const MATH_SNIPPETS = [
  "Inline expression $f(x) = x^2 + 2x + 1$ with a display block:\n\n$$\n\\sum_{k=1}^{n} k = \\frac{n(n + 1)}{2}\n$$",
  "Latency percentile estimate $p_{95} \\le 16\\,\\text{ms}$:\n\n$$\n\\mu = \\frac{1}{N} \\sum_{i=1}^{N} t_i\n$$",
  "Row height hysteresis uses $h > h_{\\max} + 24$:\n\n$$\n\\Delta h = \\left| h_{\\text{after}} - h_{\\text{before}} \\right|\n$$",
];

const TABLE_SNIPPETS = [
  "| Item | Owner | Status | Score |\n| --- | --- | --- | --- |\n| Alpha | Minji | todo | 92 |\n| Beta | Alex | review | 78 |\n| Gamma | 지수 | done | 85 |",
  "| 단계 | 항목 | 비고 |\n| --- | --- | --- |\n| 3 | 그룹화 | 빈 값 포함 |\n| 5 | 메타데이터 | 태그 중복 제거 |\n| 6 | 높이 제한 | 읽기 모드 전용 |",
];

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function noteBaseName(index, width) {
  return `Note ${String(index).padStart(width, "0")}`;
}

function pickOtherIndex(rng, total, exclude) {
  if (total <= 1) return null;
  const candidate = Math.floor(rng() * (total - 1)) + 1;
  return candidate >= exclude ? candidate + 1 : candidate;
}

function pickOtherInRange(rng, min, max, exclude) {
  const excludesInside = exclude >= min && exclude <= max;
  const count = max - min + 1 - (excludesInside ? 1 : 0);
  if (count <= 0) return null;
  const candidate = min + Math.floor(rng() * count);
  return excludesInside && candidate >= exclude ? candidate + 1 : candidate;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  // PNG CRC covers chunk type and data, excluding the 4-byte length prefix.
  crc.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([length, body, crc]);
}

function makeSolidPng(width, height, [r, g, b]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const row = Buffer.alloc(stride);
  row[0] = 0; // Filter type: None
  for (let x = 0; x < width; x++) {
    const offset = 1 + x * 3;
    row[offset] = r;
    row[offset + 1] = g;
    row[offset + 2] = b;
  }

  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    row.copy(raw, y * stride);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function fixedParent(index, total, width) {
  if (index === 2 && total >= 3) return noteBaseName(1, width);
  if (index === 3 && total >= 3) return noteBaseName(2, width);
  if (index === 4 && total >= 4) return noteBaseName(4, width);
  if (index === 5 && total >= 6) return noteBaseName(6, width);
  if (index === 6 && total >= 6) return noteBaseName(5, width);
  if (index === 7 && total >= 7) return noteBaseName(6, width);
  if (index === 8 && total >= 8) return "Missing Parent";
  return null;
}

function fixedStatus(index) {
  // Keep each fixed thread edge case within one status group.
  if (index >= 1 && index <= 3) return STATUSES[0];
  if (index === 4) return STATUSES[2];
  if (index >= 5 && index <= 7) return STATUSES[1];
  if (index === 8) return STATUSES[3];
  return null;
}

function buildBaseFile(name, extraLines = []) {
  const lines = [
    "filters:",
    "  and:",
    '    - file.ext == "md"',
    "views:",
    `  - type: ${VIEW_TYPE}`,
    `    name: ${name}`,
    ...extraLines,
  ];
  return `${lines.join("\n")}\n`;
}

function buildBaseFiles() {
  return {
    "Feed.base": buildBaseFile("Feed"),
    "Modified.base": buildBaseFile("Modified", [
      "    sort:",
      "      - property: file.mtime",
      "        direction: DESC",
    ]),
    "Grouped.base": buildBaseFile("Grouped", [
      "    groupBy:",
      "      property: note.status",
      "      direction: ASC",
    ]),
    "Due.base": buildBaseFile("Due", [
      "    groupBy:",
      "      property: note.due",
      "      direction: ASC",
    ]),
    "Reading.base": buildBaseFile("Reading", [
      "    displayMode: reading",
      '    readingMaxHeight: "480"',
    ]),
    "Threads.base": buildBaseFile("Threads", ["    enableThreads: true"]),
  };
}

function buildNote(index, total, width, rng) {
  const name = noteBaseName(index, width);
  const rank = Math.floor(rng() * 20) + 1;
  const presetStatus = fixedStatus(index);
  const status = presetStatus ?? (rng() < 0.85 ? pick(rng, STATUSES) : null);
  const due = rng() < 0.75 ? pick(rng, DUE_DATES) : null;

  const topicCount = Math.floor(rng() * 3) + 1;
  const topics = [];
  for (let i = 0; i < topicCount; i++) {
    const topic = pick(rng, TOPICS);
    if (!topics.includes(topic)) topics.push(topic);
  }

  const relatedTarget = rng() < 0.4 ? pickOtherIndex(rng, total, index) : null;

  let parent = fixedParent(index, total, width);
  if (!parent && index > 8 && rng() < 0.15) {
    // Keep random replies outside notes 1..8 so the fixed thread cases stay isolated.
    const parentIndex =
      total >= 10
        ? pickOtherInRange(rng, 9, total, index)
        : pickOtherIndex(rng, total, index);
    if (parentIndex !== null) parent = noteBaseName(parentIndex, width);
  }

  const hasTags = rng() >= 0.1;
  const tagPair = pick(rng, TAG_CASE_PAIRS);
  const extraTag1 = pick(rng, NESTED_AND_KOREAN_TAGS);
  const extraTag2 = pick(rng, NESTED_AND_KOREAN_TAGS);
  const frontmatterTags = [];
  if (hasTags) {
    frontmatterTags.push(tagPair[0]);
    if (rng() < 0.65) frontmatterTags.push(tagPair[1]);
    frontmatterTags.push(extraTag1);
    if (extraTag2 !== extraTag1 && rng() < 0.5) {
      frontmatterTags.push(extraTag2);
    }
  }

  const fm = ["---", `rank: ${rank}`];
  if (status !== null) fm.push(`status: ${status}`);
  if (due !== null) fm.push(`due: ${due}`);
  fm.push("topics:");
  for (const topic of topics) fm.push(`  - ${topic}`);
  if (relatedTarget !== null) {
    fm.push(`related: "[[${noteBaseName(relatedTarget, width)}]]"`);
  }
  if (parent !== null) fm.push(`live_feed_parent: "[[${parent}]]"`);
  if (frontmatterTags.length > 0) {
    fm.push("tags:");
    for (const tag of frontmatterTags) fm.push(`  - ${tag}`);
  }
  fm.push("---");

  const body = [];
  const linkTarget = pickOtherIndex(rng, total, index);
  const linkText =
    linkTarget !== null ? ` See [[${noteBaseName(linkTarget, width)}]].` : "";
  body.push(`${name}: ${pick(rng, PARAGRAPHS)}${linkText}`);

  const isLong = rng() < 0.05;
  if (isLong) {
    for (let p = 1; p < 40; p++) {
      if (p % 10 === 0) body.push(`## Section ${p / 10}`);
      let secondLink = "";
      if (p === 35 && total >= 2) {
        const refTarget = pickOtherIndex(rng, total, index);
        secondLink = ` Reference: [[${noteBaseName(refTarget, width)}|linked section]].`;
      }
      body.push(
        `${pick(rng, PARAGRAPHS)} ${pick(rng, PARAGRAPHS)}${secondLink}`,
      );
    }
  } else {
    const extraParagraphs = rng() < 0.15 ? 6 : Math.floor(rng() * 3);
    for (let p = 0; p < extraParagraphs; p++) {
      body.push(pick(rng, PARAGRAPHS));
    }
  }

  if (rng() < 0.25) {
    const d1 = pick(rng, DUE_DATES);
    const d2 = pick(rng, DUE_DATES);
    const d3 = pick(rng, DUE_DATES);
    body.push(
      [
        `- [ ] ${pick(rng, TASK_ITEMS)} 📅 ${d1}`,
        `- [ ] ${pick(rng, TASK_ITEMS)} 🔁 every day 📅 ${d2}`,
        `- [ ] ${pick(rng, TASK_ITEMS)} 🔁 every week 📅 ${d3}`,
        `- [x] ${pick(rng, TASK_ITEMS)} 📅 ${d1} ✅ ${d2}`,
      ].join("\n"),
    );
  }

  if (rng() < 0.15) body.push(pick(rng, TABLE_SNIPPETS));
  if (rng() < 0.15) body.push(pick(rng, CODE_SNIPPETS));
  if (rng() < 0.12) body.push(pick(rng, MATH_SNIPPETS));
  if (rng() < 0.12) body.push(`![[${pick(rng, IMAGE_SPECS).file}]]`);

  if (hasTags && rng() < 0.7) {
    const inlineTags = [
      `#${tagPair[1].toUpperCase()}`,
      `#${pick(rng, NESTED_AND_KOREAN_TAGS)}`,
    ];
    body.push(inlineTags.join(" "));
  }

  return `${fm.join("\n")}\n\n${body.join("\n\n")}\n`;
}

export function fixtureFiles({ notes = 1000, seed = 1 } = {}) {
  if (!Number.isInteger(notes) || notes < 0) {
    throw new RangeError(`notes must be a non-negative integer, got ${notes}`);
  }
  if (!Number.isInteger(seed)) {
    throw new RangeError(`seed must be an integer, got ${seed}`);
  }

  const rng = mulberry32(seed);
  const files = {};
  const width = Math.max(4, String(notes).length);

  for (const spec of IMAGE_SPECS) {
    files[spec.file] = makeSolidPng(600, 200, spec.color);
  }

  for (let i = 1; i <= notes; i++) {
    files[`${noteBaseName(i, width)}.md`] = buildNote(i, notes, width, rng);
  }

  Object.assign(files, buildBaseFiles());
  return files;
}

function shuffledOffsets(count, seed) {
  const offsets = Array.from({ length: count }, (_, i) => i);
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [offsets[i], offsets[j]] = [offsets[j], offsets[i]];
  }
  return offsets;
}

function parseStrictInt(raw, name, { min = Number.MIN_SAFE_INTEGER } = {}) {
  if (!/^-?\d+$/.test(raw)) {
    throw new Error(`Invalid --${name} value: ${raw}`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`Invalid --${name} value: ${raw}`);
  }
  return value;
}

function ensureEmptyOrNewDir(targetDir) {
  if (existsSync(targetDir)) {
    if (!statSync(targetDir).isDirectory()) {
      throw new Error(`Target path exists and is not a folder: ${targetDir}`);
    }
    if (readdirSync(targetDir).length > 0) {
      throw new Error(`Target folder is not empty: ${targetDir}`);
    }
    return;
  }
  mkdirSync(targetDir, { recursive: true });
}

function main() {
  const usage =
    "Usage: node scripts/generate-fixture-vault.mjs <empty or new folder> [--notes 1000] [--seed 1]";
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      options: {
        notes: { type: "string", default: "1000" },
        seed: { type: "string", default: "1" },
      },
      allowPositionals: true,
    });
  } catch (error) {
    console.error(error.message);
    console.error(usage);
    process.exit(1);
  }

  if (parsed.positionals.length !== 1) {
    console.error(usage);
    process.exit(1);
  }

  let notes;
  let seed;
  try {
    notes = parseStrictInt(parsed.values.notes, "notes", { min: 0 });
    seed = parseStrictInt(parsed.values.seed, "seed");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const targetDir = path.resolve(parsed.positionals[0]);
  try {
    ensureEmptyOrNewDir(targetDir);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const files = fixtureFiles({ notes, seed });
  const entries = Object.entries(files);
  // Assign unique deterministic timestamps so file.mtime sorting is reproducible.
  const offsets = shuffledOffsets(entries.length, seed);
  const createdDirs = new Set([targetDir]);

  for (let i = 0; i < entries.length; i++) {
    const [relPath, content] = entries[i];
    const fullPath = path.join(targetDir, relPath);
    const dir = path.dirname(fullPath);
    if (!createdDirs.has(dir)) {
      mkdirSync(dir, { recursive: true });
      createdDirs.add(dir);
    }
    writeFileSync(fullPath, content);
    const mtime = new Date(BASE_MTIME_MS + offsets[i] * MTIME_STEP_MS);
    utimesSync(fullPath, mtime, mtime);
  }

  console.log(
    `Generated ${notes} notes (${entries.length} files) in ${targetDir} (seed ${seed})`,
  );
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  const entry = path.resolve(process.argv[1]);
  const self = fileURLToPath(import.meta.url);
  if (entry === self) return true;
  try {
    return realpathSync(entry) === realpathSync(self);
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  main();
}
