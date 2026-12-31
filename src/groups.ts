import {
  BasesEntryGroup,
  BasesQueryResult,
  NullValue,
  TFile,
  Value,
} from "obsidian";
import { GroupInput, uniqueGroupIds } from "./model/feed-rows";

const titleOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function describe(key: BasesEntryGroup["key"]) {
  if (key === undefined) return { id: "", label: null };
  if (key instanceof NullValue) return { id: "none", label: "No value" };
  // Constructor names are minified, so the declared type identifies the value.
  const { type } = key.constructor as typeof Value;
  const label = key.toString();
  return { id: `${type}:${label}`, label };
}

/** Bases has already applied the sort, the group order and the limit. */
export function readGroups(
  data: BasesQueryResult | undefined,
  hasSort: boolean,
): GroupInput<TFile>[] {
  const groups = (data?.groupedData ?? [])
    .map((group) => ({
      ...describe(group.key),
      // Bases creates new entries on every save, but keeps each TFile.
      files: group.entries
        .map((entry) => entry.file)
        .filter((file) => file.extension === "md"),
    }))
    .filter((group) => group.files.length > 0);

  if (!hasSort && groups.length === 1 && groups[0].label === null) {
    groups[0].files.sort((a, b) => titleOrder.compare(a.basename, b.basename));
  }
  const ids = uniqueGroupIds(groups.map((group) => group.id));
  return groups.map((group, index) => ({ ...group, id: ids[index] }));
}
