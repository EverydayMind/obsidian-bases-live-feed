import { TFile } from "obsidian";
import { useLayoutEffect, useRef } from "react";
import type { CaretCrossing } from "./caret-crossing";
import { useApp } from "./hooks";
import { NoteEmbed } from "./note-embed";
import type { DisplayMode } from "./view-options";

// Spread editor creation over frames when the viewport changes completely.
// Each queued task belongs to a mounted row and can be cancelled independently.
export function createEditorQueue(win: Window) {
  const pending = new Set<() => void>();
  let frame: number | undefined;

  function next() {
    frame = undefined;
    const [task] = pending;
    if (!task) return;
    pending.delete(task);
    if (pending.size) frame = win.requestAnimationFrame(next);
    task();
  }

  return (task: () => void) => {
    pending.add(task);
    if (frame === undefined) frame = win.requestAnimationFrame(next);
    return () => {
      pending.delete(task);
      if (!pending.size && frame !== undefined) {
        win.cancelAnimationFrame(frame);
        frame = undefined;
      }
    };
  };
}

interface FeedNoteProps {
  file: TFile;
  rowKey: string;
  crossing: CaretCrossing;
  showProperties: boolean;
  mode: DisplayMode;
  scrolling: boolean;
  enqueue: ReturnType<typeof createEditorQueue>;
}

export function FeedNote({
  file,
  rowKey,
  crossing,
  showProperties,
  mode,
  scrolling,
  enqueue,
}: FeedNoteProps) {
  const app = useApp();
  const hostRef = useRef<HTMLDivElement>(null);
  const initiallyScrolling = useRef(scrolling);
  const noteRef = useRef<NoteEmbed | null>(null);
  const latestMode = useRef(mode);
  latestMode.current = mode;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const note = new NoteEmbed(
      app,
      file,
      host,
      latestMode.current,
      (departure) => crossing.leave(rowKey, departure),
    );
    noteRef.current = note;
    const remove = crossing.add(rowKey, note);
    note.load();
    const placeholder = host.createDiv({
      cls: "bases-live-feed-loading-placeholder",
      text: "Loading…",
    });

    // Skip transient rows during a fling. Subsequent scroll events must
    // never recreate an editor that has already been mounted.
    const win = host.win;
    const timer = win.setTimeout(
      () => {
        const cancel = enqueue(
          () => void note.open(placeholder).then(() => crossing.loaded(rowKey)),
        );
        note.register(cancel);
      },
      initiallyScrolling.current ? 60 : 0,
    );
    return () => {
      win.clearTimeout(timer);
      remove();
      note.unload();
      noteRef.current = null;
      host.empty();
    };
  }, [app, file, rowKey, crossing, enqueue]);

  // Switch the mounted embed in place, keeping its file and pending text.
  useLayoutEffect(() => {
    const note = noteRef.current;
    if (note?.setMode(mode)) return enqueue(() => note.showEditor());
  }, [mode, enqueue]);

  return (
    <div
      ref={hostRef}
      className={`bases-live-feed-entry-markdown${showProperties ? " show-properties" : ""}`}
    />
  );
}
