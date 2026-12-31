import type { FeedRow } from "./feed-rows";

function findNote(
  rows: readonly FeedRow<unknown>[],
  from: number,
  direction: 1 | -1,
): number | null {
  for (let i = from; i >= 0 && i < rows.length; i += direction)
    if (rows[i].kind === "note") return i;
  return null;
}

/** The note named in the header bar: the first one at or below the top row. */
export function currentNoteIndex(
  rows: readonly FeedRow<unknown>[],
  topRow: number,
): number | null {
  return findNote(rows, topRow, 1) ?? findNote(rows, topRow, -1);
}

/** The note before or after the current one. Null at either end. */
export function nextNoteIndex(
  rows: readonly FeedRow<unknown>[],
  topRow: number,
  direction: 1 | -1,
): number | null {
  const current = currentNoteIndex(rows, topRow);
  return current === null
    ? null
    : findNote(rows, current + direction, direction);
}
