import { EditorSelection } from "@codemirror/state";
import { BlockType, EditorView } from "@codemirror/view";
import type { Direction } from "./model/navigation";

export interface CaretMove {
  direction: Direction;
  /** Pixels between the caret and the left side of the text. */
  column: number;
}

/** The first position behind the properties, which the editor hides. */
function firstPosition(view: EditorView) {
  const { from, to, height } = view.lineBlockAt(0);
  const hidden = height === 0 && to > from && to < view.state.doc.length;
  return hidden ? to + 1 : 0;
}

/**
 * True if the caret is in a table that Obsidian has drawn. It focuses the
 * editor of a cell a moment later.
 */
function inDrawnBlock(view: EditorView) {
  const { head } = view.state.selection.main;
  const block = view.lineBlockAt(head);
  const parts = typeof block.type === "number" ? [block] : block.type;
  return parts.some(
    ({ type, from, to }) =>
      type === BlockType.WidgetRange && from <= head && head <= to,
  );
}

/** True if the block at the caret is the first or the last one of the text. */
function inOuterBlock(view: EditorView, direction: Direction) {
  const { from, to } = view.lineBlockAt(view.state.selection.main.head);
  return direction > 0
    ? to >= view.state.doc.length
    : from <= firstPosition(view);
}

/** True if there is no row of text below or above the caret. */
function onOuterRow(view: EditorView, direction: Direction) {
  const { main, ranges } = view.state.selection;
  if (view.composing || ranges.length > 1 || !main.empty) return false;
  if (!inOuterBlock(view, direction)) return false;
  // One long line can take several rows.
  const caret = view.coordsAtPos(main.head, main.assoc || 1);
  const end =
    direction > 0
      ? view.coordsAtPos(view.state.doc.length, -1)
      : view.coordsAtPos(firstPosition(view), 1);
  if (!caret || !end) return false;
  return direction > 0 ? end.top < caret.bottom : end.bottom > caret.top;
}

/** Obsidian edits a table cell in an editor of its own inside the note. */
function cellEditor(
  view: EditorView,
  target: HTMLElement,
  direction: Direction,
) {
  const cell = target.closest("td, th");
  if (cell?.parentElement?.closest(".cm-content") !== view.contentDOM)
    return null;
  const rows = cell.closest("table")?.querySelectorAll("tr");
  if (cell.parentElement !== rows?.[direction > 0 ? rows.length - 1 : 0])
    return null;
  return inOuterBlock(view, direction)
    ? EditorView.findFromDOM(cell as HTMLElement)
    : null;
}

/** The move out of the note that this key press asks for, if it does. */
export function moveOutOf(
  view: EditorView,
  event: KeyboardEvent,
): CaretMove | null {
  const { key, defaultPrevented, isComposing } = event;
  if (key !== "ArrowDown" && key !== "ArrowUp") return null;
  if (defaultPrevented || isComposing) return null;
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey)
    return null;

  const direction = key === "ArrowDown" ? 1 : -1;
  const target = event.target as HTMLElement;
  // Shown properties are above the text, and Obsidian moves the caret there.
  const properties = view.scrollDOM.querySelector<HTMLElement>(
    ":scope > .cm-sizer > .metadata-container",
  );
  if (direction < 0 && properties?.offsetHeight) {
    const heading = target.closest(".metadata-properties-heading");
    if (heading && properties.contains(heading))
      return { direction, column: 0 };
    if (target === view.contentDOM) return null;
  }

  const editor =
    target === view.contentDOM ? view : cellEditor(view, target, direction);
  if (!editor || inDrawnBlock(editor) || !onOuterRow(editor, direction))
    return null;
  const { head, assoc, goalColumn } = editor.state.selection.main;
  const caret = editor.coordsAtPos(head, assoc || 1);
  const left = view.contentDOM.getBoundingClientRect().left;
  return {
    direction,
    column:
      (editor === view ? goalColumn : undefined) ??
      (caret ? caret.left - left : 0),
  };
}

// Obsidian can need a few frames to draw a table that was out of sight.
const TABLE_MS = 500;

/** Scrolls the feed until the caret is in sight. */
function reveal(view: EditorView) {
  const { head } = view.state.selection.main;
  const { node } = view.domAtPos(head);
  // CodeMirror ignores requests to scroll while the whole editor is out of
  // sight, so the browser has to begin.
  const isElement = node.nodeType === Node.ELEMENT_NODE;
  const element = isElement ? (node as Element) : node.parentElement;
  element?.scrollIntoView({ block: "nearest" });
  view.dispatch({ effects: EditorView.scrollIntoView(head) });
}

/**
 * In a table, Obsidian focuses the editor of a cell, but does not scroll to it.
 * CodeMirror cannot do that either: it takes the table for a scroll container.
 */
function revealCell(view: EditorView, bar: HTMLElement) {
  const onFocus = (event: FocusEvent) => {
    const cell = (event.target as Element).closest<HTMLElement>("td, th");
    cell?.win.requestAnimationFrame(() => {
      if (!cell.contains(cell.doc.activeElement)) return;
      cell.scrollIntoView({ block: "nearest" });
      const room =
        cell.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
      const feed = bar.closest(".bases-live-feed-container")?.parentElement;
      if (feed && room < 0) feed.scrollTop += room;
    });
  };
  view.contentDOM.addEventListener("focusin", onFocus, {
    signal: AbortSignal.timeout(TABLE_MS),
  });
}

/**
 * Puts the caret on the first or the last row, at the column it came from.
 * @param bar the header bar, which covers the top of the feed.
 */
export function moveInto(
  view: EditorView,
  { direction, column }: CaretMove,
  bar: HTMLElement,
) {
  const put = (position: number, side: number) => {
    const caret = EditorSelection.cursor(position, side, undefined, column);
    view.dispatch({
      // A bare cursor would lose its side and column.
      selection: EditorSelection.create([caret]),
      userEvent: "select",
    });
  };
  view.focus();
  revealCell(view, bar);
  put(direction > 0 ? firstPosition(view) : view.state.doc.length, direction);

  reveal(view);
  const { head } = view.state.selection.main;
  // Obsidian chooses the place in a table.
  if (!view.hasFocus || inDrawnBlock(view)) return;
  const row = view.coordsAtPos(head, direction);
  if (!row) return;
  const position = view.posAtCoords(
    {
      x: view.contentDOM.getBoundingClientRect().left + column,
      y: (row.top + row.bottom) / 2,
    },
    false,
  );
  // Where a long line wraps, stay on this side of the break.
  if (position !== head) put(position, -direction);
}
