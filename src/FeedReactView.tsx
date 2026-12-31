import {
  defaultRangeExtractor,
  observeElementOffset,
  Range,
  useVirtualizer,
} from "@tanstack/react-virtual";
import { Menu, TFile } from "obsidian";
import {
  CSSProperties,
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import { useApp } from "./hooks";
import { createEditorQueue, FeedNote } from "./FeedNote";

export interface FeedNavigation {
  move: (direction: 1 | -1) => void;
}

interface FeedReactViewProps {
  ref: Ref<FeedNavigation>;
  files: TFile[];
  scrollElement: HTMLElement;
  showProperties: boolean;
}

interface FocusedNote {
  file: TFile;
  index: number;
}

export function FeedReactView({
  ref,
  files,
  scrollElement,
  showProperties,
}: FeedReactViewProps) {
  const app = useApp();
  const [focused, setFocused] = useState<FocusedNote | null>(null);
  const enqueue = useMemo(
    () => createEditorQueue(scrollElement.win),
    [scrollElement],
  );

  // A save can move the note in a feed sorted by modification time. Keep
  // its editor at the same position until focus leaves, respecting filters.
  const ordered = useMemo(() => {
    if (!focused || files[focused.index] === focused.file) return files;
    const index = files.indexOf(focused.file);
    if (index < 0) return files;
    const result = files.slice();
    result.splice(index, 1);
    result.splice(focused.index, 0, focused.file);
    return result;
  }, [files, focused]);

  const pinned = focused ? Math.min(focused.index, ordered.length - 1) : -1;
  useEffect(() => {
    // A filter can unmount an editor without dispatching a blur event.
    if (focused && ordered[pinned] !== focused.file) setFocused(null);
  }, [focused, ordered, pinned]);
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      // Scrolling away must not destroy an active selection or IME session.
      if (
        focused &&
        ordered[pinned] === focused.file &&
        !indexes.includes(pinned)
      ) {
        if (pinned < range.startIndex) indexes.unshift(pinned);
        else indexes.push(pinned);
      }
      return indexes;
    },
    [focused, ordered, pinned],
  );

  const list = useVirtualizer<HTMLElement, HTMLDivElement>({
    count: ordered.length,
    getScrollElement: () => scrollElement,
    getItemKey: useCallback((i: number) => ordered[i].path, [ordered]),
    // Match the rounded row measurements on high-DPI displays.
    observeElementOffset: (instance, update) =>
      observeElementOffset(instance, (offset, scrolling) =>
        update(Math.round(offset), scrolling),
      ),
    estimateSize: () => 280,
    overscan: 1,
    rangeExtractor,
  });
  // Compensate for size changes above the viewport, never for typing
  // inside a long note that straddles the top of the viewport.
  list.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) =>
    item.end <= (instance.scrollOffset ?? 0);

  const rows = list.getVirtualItems();
  const first = list.range?.startIndex ?? 0;

  useImperativeHandle(
    ref,
    () => ({
      move(direction) {
        if (!list.range) return;
        list.scrollToIndex(list.range.startIndex + direction, {
          align: "start",
        });
      },
    }),
    [list],
  );

  if (!ordered.length) {
    return <div className="bases-live-feed-empty">No notes to display</div>;
  }

  return (
    <>
      <div className="bases-live-feed-sticky-header">{ordered[first]?.basename}</div>
      <div className="bases-live-feed-list" style={{ height: list.getTotalSize() }}>
        {rows.map((row) => {
          const file = ordered[row.index];
          return (
            <div
              className="bases-live-feed-list-item"
              key={row.key}
              data-index={row.index}
              ref={list.measureElement}
              style={
                {
                  top: row.start,
                  "--bases-live-feed-estimate": `${row.size}px`,
                } as CSSProperties
              }
            >
              <div
                className="bases-live-feed-entry-header"
                onContextMenu={(event) => {
                  event.preventDefault();
                  const menu = Menu.forEvent(event.nativeEvent);
                  app.workspace.handleLinkContextMenu(menu, file.path, "");
                }}
              >
                <a
                  className="bases-live-feed-entry-title"
                  href="#"
                  onClick={(event) => {
                    event.preventDefault();
                    void app.workspace.openLinkText(
                      file.path,
                      "",
                      event.ctrlKey || event.metaKey,
                    );
                  }}
                  onMouseEnter={(event) => {
                    app.workspace.trigger("hover-link", {
                      event: event.nativeEvent,
                      source: "bases",
                      hoverParent: app.renderContext,
                      targetEl: event.currentTarget,
                      linktext: file.path,
                    });
                  }}
                >
                  {file.basename}
                </a>
              </div>
              <div
                className="bases-live-feed-entry-content"
                onFocusCapture={() => setFocused({ file, index: row.index })}
                onBlurCapture={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocused(null);
                  }
                }}
              >
                <FeedNote
                  file={file}
                  showProperties={showProperties}
                  scrolling={list.isScrolling}
                  enqueue={enqueue}
                />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
