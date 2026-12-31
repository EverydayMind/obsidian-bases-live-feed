export interface ThreadRow<F> {
  file: F;
  depth: 0 | 1;
  root: F;
}

/** One-level threads. Every input file is returned exactly once. */
export function flattenThreads<F>(
  files: F[],
  parentOf: (file: F) => F | null,
): ThreadRow<F>[] {
  const members = new Set(files);
  const rootOf = new Map<F, F | null>(); // null: the chain ends in a cycle
  const parentIn = (file: F) => {
    const parent = parentOf(file);
    return parent && parent !== file && members.has(parent) ? parent : null;
  };
  for (const file of files) {
    // Most notes are not replies, and this runs on every save.
    if (!parentIn(file)) {
      rootOf.set(file, file);
      continue;
    }
    const path = new Set<F>();
    let current = file;
    let root: F | null;
    for (;;) {
      const known = rootOf.get(current);
      if (known !== undefined) {
        root = known;
        break;
      }
      if (path.has(current)) {
        root = null;
        break;
      }
      path.add(current);
      const parent = parentIn(current);
      if (!parent) {
        root = current;
        break;
      }
      current = parent;
    }
    for (const node of path) rootOf.set(node, root);
  }
  const replies = new Map<F, F[]>();
  const roots: F[] = [];
  for (const file of files) {
    const root = rootOf.get(file);
    if (!root || root === file) {
      roots.push(file);
      continue;
    }
    const list = replies.get(root);
    if (list) list.push(file);
    else replies.set(root, [file]);
  }
  return roots.flatMap((root) => [
    { file: root, depth: 0 as const, root },
    ...(replies.get(root) ?? []).map((file) => ({
      file,
      depth: 1 as const,
      root,
    })),
  ]);
}
