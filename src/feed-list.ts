import {
  defaultRangeExtractor,
  elementScroll,
  measureElement,
  observeElementOffset,
  Range,
  useVirtualizer,
} from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { FeedRow, keepDomOrder } from "./model/feed-rows";
import { useScrollAnchor } from "./scroll-anchor";

interface FeedListOptions<F> {
  rows: FeedRow<F>[];
  scrollElement: HTMLElement;
  /** Row of the focused note. */
  pinnedKey: string | null;
  /** Row under a pressed pointer. */
  pressedKey: string | null;
  /** Row that the caret is waiting to enter. */
  awaitedKey: string | null;
  /** A new value means that every known height is wrong. */
  layout: string;
  /** How far into a row the viewport can still start under the new layout. */
  maxOffset: (row: FeedRow<F>) => number;
}

function estimateRow(row: FeedRow<unknown>) {
  if (row.kind === "group") return 40;
  return row.collapsed ? 48 : 280;
}

/** The virtual list, and everything that keeps rows where the user left them. */
export function useFeedList<F>({
  rows,
  scrollElement,
  pinnedKey,
  pressedKey,
  awaitedKey,
  layout,
  maxOffset,
}: FeedListOptions<F>) {
  const indexes = useMemo(
    () => new Map(rows.map((row, index) => [row.key, index])),
    [rows],
  );
  const indexOf = useCallback((key: string) => indexes.get(key), [indexes]);

  const pinned = pinnedKey ? indexOf(pinnedKey) : undefined;
  const pressed = pressedKey ? indexOf(pressedKey) : undefined;
  const awaited = awaitedKey ? indexOf(awaitedKey) : undefined;
  const rangeExtractor = useCallback(
    (range: Range) => {
      // Scrolling away must not destroy an active selection or IME session,
      // and a pressed button must still be there when the pointer is released.
      const visible = new Set(defaultRangeExtractor(range));
      if (pinned !== undefined) visible.add(pinned);
      if (pressed !== undefined) visible.add(pressed);
      if (awaited !== undefined) visible.add(awaited);
      return [...visible].sort((a, b) => a - b);
    },
    [pinned, pressed, awaited],
  );

  /** Where the list has scrolled to since the last scroll event. */
  const target = useRef<number | null>(null);
  const list = useVirtualizer<HTMLElement, HTMLDivElement>({
    count: rows.length,
    getScrollElement: () => scrollElement,
    getItemKey: useCallback((index: number) => rows[index].key, [rows]),
    // Match the rounded row measurements on high-DPI displays.
    observeElementOffset: (instance, update) =>
      observeElementOffset(instance, (offset, scrolling) => {
        target.current = null;
        update(Math.round(offset), scrolling);
      }),
    scrollToFn: (offset, options, instance) => {
      target.current = offset + (options.adjustments ?? 0);
      elementScroll(offset, options, instance);
    },
    // Rows of a hidden tab have no height. Keep what is already known.
    measureElement: (element, entry, instance) =>
      measureElement(element, entry, instance) ||
      (instance.measurementsCache[instance.indexFromElement(element)]?.size ??
        0),
    estimateSize: (index) => estimateRow(rows[index]),
    overscan: 1,
    rangeExtractor,
  });
  const { hold, isHolding } = useScrollAnchor(list, indexOf, scrollElement);
  // Compensate for size changes above the viewport, never for typing
  // inside a long note that straddles the top of the viewport. While something
  // else keeps a row in place, that already covers these changes.
  list.shouldAdjustScrollPositionOnItemSizeChange = (
    item,
    _delta,
    instance,
  ) => {
    if (pressedKey !== null || isHolding()) return false;
    // The list corrects the offset of the last scroll event. If the feed has
    // jumped elsewhere since then, that would take it back.
    const offset = instance.scrollOffset ?? 0;
    const known = target.current ?? offset;
    const { scrollTop, scrollHeight, clientHeight } = scrollElement;
    const cutOff =
      scrollTop < known && scrollTop + clientHeight >= scrollHeight - 1;
    if (Math.abs(scrollTop - known) > 1 && !cutOff) {
      instance.scrollOffset = offset + Math.round(scrollTop - known);
      target.current = scrollTop;
    }
    return item.end <= (instance.scrollOffset ?? 0);
  };

  // Read before getTotalSize(): both use the measurements of this render.
  const items = list.getVirtualItems();
  const first = list.range?.startIndex ?? 0;

  const measureRows = useCallback(() => {
    list.elementsCache.forEach((element) => {
      if (element.isConnected) list.measureElement(element);
    });
  }, [list]);

  // React detaches a ref before it removes the element, so the list still has
  // the element. Its late resize event would stop the row that took its index
  // from being measured.
  useLayoutEffect(() => list.measureElement(null));

  // Forget the known heights after a layout change, but stay at the same place
  // in the same note while the new heights arrive.
  const measuredLayout = useRef(layout);
  useLayoutEffect(() => {
    if (measuredLayout.current === layout) return;
    measuredLayout.current = layout;
    const scrollTop = Math.round(scrollElement.scrollTop);
    const top = list.getVirtualItemForOffset(scrollTop);
    if (!top) return;
    let offset = scrollTop - top.start;
    if (offset > maxOffset(rows[top.index])) offset = 0;
    hold(String(top.key), offset);
    list.measure();
    // Rebuild the estimates, then add the rows whose height did not change:
    // ResizeObserver never reports those.
    list.getTotalSize();
    measureRows();
    list.getTotalSize();
    const { start, size } = list.measurementsCache[top.index];
    // The next render must not mount the rows at the old offset.
    list.scrollOffset = start + Math.min(offset, Math.max(0, size - 1));
  });

  // Another note can move from below to above the focused one, or back. And while
  // the pointer is down, notes that still load must not push the row away from it.
  const committed = useRef<{
    rows: unknown;
    positions: typeof list.measurementsCache;
    indexOf: typeof indexOf;
  }>(null);
  useLayoutEffect(() => {
    const positions = list.measurementsCache;
    const previous = committed.current;
    committed.current = { rows, positions, indexOf };
    const key = pressedKey ?? pinnedKey;
    if (!key || !previous || isHolding()) return;
    if (pressedKey === null && previous.rows === rows) return;
    const now = positions[indexOf(key) ?? -1];
    const before = previous.positions[previous.indexOf(key) ?? -1];
    if (!now || !before || now.start === before.start) return;
    const { scrollTop, clientHeight } = scrollElement;
    if (before.start < scrollTop + clientHeight && before.end > scrollTop)
      scrollElement.scrollTop = scrollTop + now.start - before.start;
  });

  // Moving the DOM node that holds the caret would blur it, and moving a pressed
  // one would cancel the click, so the elements keep their order meanwhile.
  // Their position is absolute.
  const domOrder = useRef<string[]>([]);
  const byKey = new Map(items.map((item) => [String(item.key), item]));
  const keys =
    pinnedKey || pressedKey
      ? keepDomOrder(domOrder.current, [...byKey.keys()])
      : [...byKey.keys()];
  useLayoutEffect(() => {
    domOrder.current = keys;
  });

  const mounted = keys.flatMap((key) => {
    const item = byKey.get(key);
    return item && rows[item.index] ? [{ item, row: rows[item.index] }] : [];
  });
  return { list, mounted, first, hold, indexOf, measureRows };
}
