import type { FeedRow } from "./feed-rows";

/** 1 is down, -1 is up. */
export type Direction = 1 | -1;

function findNote(
  rows: readonly FeedRow<unknown>[],
  from: number,
  direction: Direction,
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
  direction: Direction,
): number | null {
  const current = currentNoteIndex(rows, topRow);
  return current === null
    ? null
    : findNote(rows, current + direction, direction);
}

/** The nearest note before or after a row whose text is not collapsed. */
export function nextOpenNoteIndex(
  rows: readonly FeedRow<unknown>[],
  from: number,
  direction: Direction,
): number | null {
  for (
    let index = findNote(rows, from + direction, direction);
    index !== null;
    index = findNote(rows, index + direction, direction)
  ) {
    const row = rows[index];
    if (row.kind === "note" && !row.collapsed) return index;
  }
  return null;
}
