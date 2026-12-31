const utf8 = new TextEncoder();
const MAX_BASE_BYTES = 200 - utf8.encode(" 99.md").length;
const DEVICE_NAME =
  /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])(?= *\.|$)/i;

function truncate(base: string, budget: number): string {
  if (utf8.encode(base).length <= budget) return base;
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let bytes = 0;
  for (const { segment, index } of segments.segment(base)) {
    bytes += utf8.encode(segment).length;
    if (bytes > budget) return base.slice(0, index).replace(/[ .]+$/, "");
  }
  return base;
}

function fitName(name: string, suffix: string): string {
  const cleaned = name
    .replace(/[ \p{Cc}\\/:*?"<>|#^[\]]+/gu, " ")
    .replace(/^[ .]+|[ .]+$/g, "");
  const budget = MAX_BASE_BYTES - utf8.encode(suffix).length;
  const base = truncate(cleaned, budget);

  // The suffix protects a bare device name. A dot before it still starts an extension.
  if (!DEVICE_NAME.test(base + suffix)) return base;
  return truncate(base.replace(DEVICE_NAME, "$&_"), budget);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function replyBaseName(parentBasename: string, now: Date): string {
  const year = String(now.getFullYear()).padStart(4, "0");
  const date = year + pad(now.getMonth() + 1) + pad(now.getDate());
  const time =
    pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
  const suffix = " - Reply " + date + "-" + time;
  return (fitName(parentBasename, suffix) || "Note") + suffix;
}

export function sanitizeBaseName(name: string): string {
  return fitName(name, "");
}

export function candidateNames(base: string, limit: number): string[] {
  return Array.from({ length: limit }, (_, i) =>
    i === 0 ? base : base + " " + (i + 1),
  );
}

export function hasUnlinkableChars(path: string): boolean {
  return /[#^|[\]]/.test(path);
}

function endLine(text: string): string {
  return text.replace(/[\r\n]+$/, "") + "\n";
}

export function replyContent(frontmatterYaml: string, body: string): string {
  return (
    "---\n" + endLine(frontmatterYaml) + "---\n" + (body ? endLine(body) : "")
  );
}
