import type { BasesAllOptions } from "obsidian";

export type DisplayMode = "live" | "reading";

export interface ViewOptions {
  displayMode: DisplayMode;
  showCreated: boolean;
  showModified: boolean;
  showTags: boolean;
  /** Pixels, or 0 for no limit. */
  readingMaxHeight: number;
  enableThreads: boolean;
  showProperties: boolean;
  displayAsCards: boolean;
}

const MODES: Record<DisplayMode, string> = {
  live: "Live Preview",
  reading: "Reading view",
};
const HEIGHTS: Record<string, string> = {
  "0": "No limit",
  "320": "Short (320 px)",
  "480": "Medium (480 px)",
  "720": "Tall (720 px)",
};

/** Values come from hand-editable YAML, so anything unexpected is a default. */
export function readViewOptions(get: (key: string) => unknown): ViewOptions {
  const height = String(get("readingMaxHeight"));
  return {
    displayMode: get("displayMode") === "reading" ? "reading" : "live",
    showCreated: get("showCreated") === true,
    showModified: get("showModified") === true,
    showTags: get("showTags") === true,
    readingMaxHeight: Object.hasOwn(HEIGHTS, height) ? Number(height) : 0,
    enableThreads: get("enableThreads") === true,
    showProperties: get("showProperties") === true,
    displayAsCards: get("displayAsCards") === true,
  };
}

// Do not use shouldHide here: its signature changed between API versions.
export function viewOptions(): BasesAllOptions[] {
  const toggle = (key: keyof ViewOptions, displayName: string) =>
    ({ key, type: "toggle", displayName, default: false }) as const;
  return [
    {
      key: "displayMode",
      type: "dropdown",
      displayName: "Show notes in",
      default: "live",
      options: MODES,
    },
    toggle("showCreated", "Show created date"),
    toggle("showModified", "Show modified date"),
    toggle("showTags", "Show tags"),
    toggle("displayAsCards", "Display notes as cards"),
    {
      key: "readingMaxHeight",
      type: "dropdown",
      displayName: "Limit note height in reading view",
      default: "0",
      options: HEIGHTS,
    },
    toggle("enableThreads", "Show replies as threads"),
    toggle("showProperties", "Show note properties (experimental)"),
  ];
}
