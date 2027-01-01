import type { CaretMove } from "./editor-caret";
import type { FeedRow } from "./model/feed-rows";
import { nextOpenNoteIndex } from "./model/navigation";

/** A caret that wants to leave its note. */
export interface Departure extends CaretMove {
  /** False once the user has typed, or has moved the caret or the focus. */
  isCurrent(): boolean;
}

interface CrossableNote {
  readonly loading: boolean;
  /** False if the note cannot be edited here. */
  enter(move: CaretMove): boolean;
}

/**
 * Moves the caret from one note of the feed to the next. The next one can still
 * be loading, or be too far away to exist in the list. Then the caret stays
 * where it is until that note is ready.
 */
export class CaretCrossing {
  private rows: readonly FeedRow<unknown>[] = [];
  private readonly notes = new Map<string, CrossableNote>();
  /** Rows that turned out to have no editor, also after they are removed. */
  private readonly editorless = new Set<string>();
  private waiting: { from: string; to: string; departure: Departure } | null =
    null;

  /** @param mount asks the list to create a row that is not on screen. */
  constructor(private readonly mount: (key: string | null) => void) {}

  setRows(rows: readonly FeedRow<unknown>[]) {
    this.rows = rows;
    // The awaited note can come back long after the key press.
    if (!rows.some((row) => row.key === this.waiting?.to)) this.wait(null);
  }

  add(key: string, note: CrossableNote): () => void {
    this.notes.set(key, note);
    return () => {
      if (this.notes.get(key) === note) this.notes.delete(key);
    };
  }

  /** Returns false if there is no note to move to. */
  leave(from: string, departure: Departure): boolean {
    this.wait(null);
    const { rows } = this;
    let index: number | null = rows.findIndex((row) => row.key === from);
    if (index < 0) return false;
    while (
      (index = nextOpenNoteIndex(rows, index, departure.direction)) !== null
    ) {
      const { key } = rows[index];
      const note = this.notes.get(key);
      if (note && !note.loading) {
        if (note.enter(departure)) return true;
        this.editorless.add(key);
      } else if (!this.editorless.has(key)) {
        this.wait({ from, to: key, departure });
        return true;
      }
    }
    return false;
  }

  /** Call this when the note of a row has finished loading. */
  loaded(key: string) {
    const { waiting } = this;
    if (waiting?.to !== key) return;
    this.wait(null);
    if (waiting.departure.isCurrent())
      this.leave(waiting.from, waiting.departure);
  }

  private wait(next: typeof this.waiting) {
    if (this.waiting?.to !== next?.to) this.mount(next?.to ?? null);
    this.waiting = next;
  }
}
