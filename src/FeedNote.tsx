import { TFile } from "obsidian";
import { useLayoutEffect, useRef } from "react";
import { useApp } from "./hooks";
import { NoteEmbed } from "./note-embed";

// Spread editor creation over frames when the viewport changes completely.
// Each queued task belongs to a mounted row and can be cancelled independently.
export function createEditorQueue(win: Window) {
  const pending = new Set<() => void>();
  let frame: number | undefined;

  function next() {
    frame = undefined;
    const task = pending.values().next().value;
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
  showProperties: boolean;
  scrolling: boolean;
  enqueue: ReturnType<typeof createEditorQueue>;
}

export function FeedNote({
  file,
  showProperties,
  scrolling,
  enqueue,
}: FeedNoteProps) {
  const app = useApp();
  const hostRef = useRef<HTMLDivElement>(null);
  const initiallyScrolling = useRef(scrolling);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const note = new NoteEmbed(app, file, host);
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
        const cancel = enqueue(() => void note.open(placeholder));
        note.register(cancel);
      },
      initiallyScrolling.current ? 60 : 0,
    );
    return () => {
      win.clearTimeout(timer);
      note.unload();
      host.empty();
    };
  }, [app, file, enqueue]);

  return (
    <div
      ref={hostRef}
      className={`bases-live-feed-entry-markdown${showProperties ? " show-properties" : ""}`}
    />
  );
}
