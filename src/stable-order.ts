import { TFile } from "obsidian";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { OVERLAYS } from "./overlays";
import { applyPin, GroupInput, Pin } from "./model/feed-rows";

export type ParentOf = (file: TFile) => TFile | null;

export interface FeedSource {
  groups: GroupInput<TFile>[];
  parentOf: ParentOf;
}

interface NotePin extends Pin<TFile> {
  /**
   * Thread links of the note and those above it when it got focus. A new link
   * could move the note, or hide it below a collapsed one.
   */
  parents: ReadonlyMap<TFile, TFile | null>;
  element: HTMLElement;
}

/** The row of this feed that contains the node. Its note can embed a feed too. */
function rowKeyOf(node: Node, scrollElement: HTMLElement) {
  let key = "";
  for (
    let element = node as HTMLElement | null;
    element && element !== scrollElement;
    element = element.parentElement
  )
    key = element.dataset?.key ?? key;
  return key;
}

/**
 * Saving a note can move it, and with it everything else. This keeps the
 * focused note in place, and keeps the whole list in place while a pointer is
 * down so that the release still hits what the user pressed.
 */
export function useStableOrder(latest: FeedSource, scrollElement: HTMLElement) {
  const [pin, setPin] = useState<NotePin | null>(null);
  // Empty if the pointer is not on a row.
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  const live = useMemo<FeedSource>(
    () =>
      pin
        ? {
            groups: applyPin(latest.groups, pin),
            parentOf: (file) =>
              pin.parents.get(file) ??
              (pin.parents.has(file) ? null : latest.parentOf(file)),
          }
        : latest,
    [latest, pin],
  );
  const committed = useRef(live);
  const source = pressedKey === null ? live : committed.current;
  useLayoutEffect(() => {
    committed.current = source;
  }, [source]);

  useEffect(() => {
    const { win } = scrollElement;
    let down = false;
    let timer: number | undefined;
    const press = (event: PointerEvent) => {
      // Releasing the native scrollbar is not always reported.
      if (event.target === scrollElement) return;
      win.clearTimeout(timer);
      down = true;
      setPressedKey(rowKeyOf(event.target as Node, scrollElement));
    };
    const release = () => {
      if (!down) return;
      down = false;
      // The click event is dispatched after pointerup.
      timer = win.setTimeout(() => setPressedKey(null));
    };
    const move = (event: PointerEvent) => {
      if (!event.buttons) release();
    };
    scrollElement.addEventListener("pointerdown", press, true);
    win.addEventListener("pointerup", release, true);
    win.addEventListener("pointercancel", release, true);
    win.addEventListener("pointermove", move, true);
    win.addEventListener("blur", release);
    return () => {
      win.clearTimeout(timer);
      scrollElement.removeEventListener("pointerdown", press, true);
      win.removeEventListener("pointerup", release, true);
      win.removeEventListener("pointercancel", release, true);
      win.removeEventListener("pointermove", move, true);
      win.removeEventListener("blur", release);
    };
  }, [scrollElement]);

  useEffect(() => {
    if (!pin) return;
    const { doc, win } = scrollElement;
    let timer: number | undefined;
    const check = () => {
      const active = doc.activeElement;
      // When the whole window loses focus, the note gets it back later.
      if (!doc.hasFocus() || active?.closest(OVERLAYS)) return;
      if (pin.element.isConnected && pin.element.contains(active)) return;
      setPin((current) => (current === pin ? null : current));
    };
    const schedule = () => {
      win.clearTimeout(timer);
      timer = win.setTimeout(check);
    };
    // Removing a focused editor does not always dispatch a blur event.
    schedule();
    doc.addEventListener("focusin", schedule);
    doc.addEventListener("focusout", schedule);
    doc.addEventListener("pointerup", schedule);
    win.addEventListener("focus", schedule);
    return () => {
      win.clearTimeout(timer);
      doc.removeEventListener("focusin", schedule);
      doc.removeEventListener("focusout", schedule);
      doc.removeEventListener("pointerup", schedule);
      win.removeEventListener("focus", schedule);
    };
    // Recheck after an update: the focused note may have been filtered out.
  }, [pin, source, scrollElement]);

  const pinNote = useCallback(
    (file: TFile, groupId: string, element: HTMLElement) => {
      const { groups, parentOf } = committed.current;
      const groupIndex = groups.findIndex((group) => group.id === groupId);
      const group = groups[groupIndex];
      if (!group) return;
      const parents = new Map<TFile, TFile | null>();
      for (
        let at: TFile | null = file;
        at && !parents.has(at);
        at = parents.get(at) ?? null
      )
        parents.set(at, parentOf(at));
      setPin((current) =>
        current?.file === file && current.element === element
          ? current
          : {
              file,
              groupId,
              groupLabel: group.label,
              groupIndex,
              index: group.files.indexOf(file),
              parents,
              element,
            },
      );
    },
    [],
  );

  return { source, pressedKey, pinnedFile: pin?.file ?? null, pinNote };
}
