import { flattenThreads } from "./threads";

export interface GroupInput<F> {
  id: string;
  label: string | null;
  files: F[];
}
export interface Pin<F> {
  file: F;
  groupId: string;
  groupLabel: string | null;
  groupIndex: number;
  index: number;
}
export type FeedRow<F> =
  | {
      kind: "group";
      key: string;
      groupId: string;
      label: string;
      count: number;
      collapsed: boolean;
    }
  | {
      kind: "note";
      key: string;
      file: F;
      groupId: string;
      indexInGroup: number;
      depth: 0 | 1;
      /** The note itself, or the note this reply is shown under. */
      root: F;
      replyCount: number;
      collapsed: boolean;
    };

/** Keeps the focused note where it was until focus leaves. */
export function applyPin<F>(
  groups: GroupInput<F>[],
  pin: Pin<F> | null,
): GroupInput<F>[] {
  if (!pin || !groups.some((g) => g.files.includes(pin.file))) return groups;
  const others = groups.map((g) => ({
    ...g,
    files: g.files.filter((f) => f !== pin.file),
  }));
  let target = others.find((g) => g.id === pin.groupId);
  // Drop a group that held only this note first: it would shift the position.
  const result = others.filter((g) => g.files.length > 0 || g === target);
  if (!target) {
    target = { id: pin.groupId, label: pin.groupLabel, files: [] };
    result.splice(Math.min(pin.groupIndex, result.length), 0, target);
  }
  target.files.splice(Math.min(pin.index, target.files.length), 0, pin.file);
  return result;
}

export function buildRows<F>(
  groups: GroupInput<F>[],
  options: {
    idOf: (file: F) => string;
    collapsedNotes: ReadonlySet<string>;
    collapsedGroups: ReadonlySet<string>;
    parentOf?: (file: F) => F | null;
  },
): FeedRow<F>[] {
  const rows: FeedRow<F>[] = [];
  for (const group of groups) {
    if (group.label !== null) {
      const collapsed = options.collapsedGroups.has(group.id);
      rows.push({
        kind: "group",
        key: `g:${group.id}`,
        groupId: group.id,
        label: group.label,
        count: group.files.length,
        collapsed,
      });
      if (collapsed) continue;
    }
    const position = new Map(group.files.map((file, index) => [file, index]));
    const threads = flattenThreads(
      group.files,
      options.parentOf ?? (() => null),
    );
    const replyCount = new Map<F, number>();
    for (const t of threads)
      if (t.depth) replyCount.set(t.root, (replyCount.get(t.root) ?? 0) + 1);
    for (const { file, depth, root } of threads) {
      if (depth === 1 && options.collapsedNotes.has(options.idOf(root)))
        continue;
      const id = options.idOf(file);
      rows.push({
        kind: "note",
        key: `n:${id}`,
        file,
        groupId: group.id,
        indexInGroup: position.get(file) ?? 0,
        depth,
        root,
        replyCount: replyCount.get(file) ?? 0,
        collapsed: options.collapsedNotes.has(id),
      });
    }
  }
  return rows;
}

export function keepDomOrder(
  previous: readonly string[],
  next: readonly string[],
): string[] {
  const existing = new Set(previous);
  const runs = new Map<string, string[]>();
  const prefix: string[] = [];
  let run = prefix;

  // Move each run of new keys with its preceding surviving DOM node.
  for (const key of next) {
    if (existing.has(key)) {
      run = [];
      runs.set(key, run);
    }
    run.push(key);
  }
  return prefix.concat(previous.flatMap((key) => runs.get(key) ?? []));
}

export function uniqueGroupIds(ids: readonly string[]): string[] {
  // Reserve literal IDs so a generated suffix cannot steal another group's state.
  const used = new Set(ids);
  const nextSuffix = new Map<string, number>();
  return ids.map((id) => {
    let suffix = nextSuffix.get(id);
    if (suffix === undefined) {
      nextSuffix.set(id, 2);
      return id;
    }
    while (used.has(`${id}#${suffix}`)) suffix++;
    const unique = `${id}#${suffix}`;
    used.add(unique);
    nextSuffix.set(id, suffix + 1);
    return unique;
  });
}
