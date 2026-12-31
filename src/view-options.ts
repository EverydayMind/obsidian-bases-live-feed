import type { BasesAllOptions } from "obsidian";

export interface ViewOptions {
  showProperties: boolean;
}

/** Values come from hand-editable YAML, so anything unexpected is a default. */
export function readViewOptions(get: (key: string) => unknown): ViewOptions {
  return {
    showProperties: get("showProperties") === true,
  };
}

export function viewOptions(): BasesAllOptions[] {
  return [
    {
      key: "showProperties",
      type: "toggle",
      displayName: "Show note properties (experimental)",
      default: false,
    },
  ];
}
