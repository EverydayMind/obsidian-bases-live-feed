export interface Pos {
  line: number;
  ch: number;
}
export interface LineEdit {
  from: Pos;
  to: Pos;
  text: string;
  cursor: Pos;
}

const CHECKBOX = /^[\s>]*(?:[-*+]|\d+[.)]) +\[.\]/u;

/** Mirrors the edit and caret rules of Tasks' own "Toggle task done" command. */
export function planLineEdit(
  before: string,
  after: string,
  cursor: Pos,
  isLastLine: boolean,
): LineEdit | null {
  if (after === before) return null;
  const { line } = cursor;
  if (after === "" && !isLastLine) {
    return {
      from: { line, ch: 0 },
      to: { line: line + 1, ch: 0 },
      text: "",
      cursor: { line, ch: 0 },
    };
  }
  const lines = after.split("\n");
  const last = lines[lines.length - 1];
  const becameCheckbox = !CHECKBOX.test(before) && CHECKBOX.test(after);
  return {
    from: { line, ch: 0 },
    to: { line, ch: before.length },
    text: after,
    cursor: {
      line: line + lines.length - 1,
      ch: becameCheckbox ? last.length : Math.min(cursor.ch, last.length),
    },
  };
}
