import type { TFile } from "obsidian";
import {
  CSSProperties,
  Ref,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { CaretCrossing } from "./caret-crossing";
import { useFeedList } from "./feed-list";
import { createEditorQueue, FeedNote } from "./FeedNote";
import { buildRows } from "./model/feed-rows";
import { currentNoteIndex, Direction, nextNoteIndex } from "./model/navigation";
import { getStableFileId } from "./model/stable-file-id";
import { FeedSource, useStableOrder } from "./stable-order";
import { GroupHeader } from "./ui/GroupHeader";
import { ExpandableBody } from "./ui/ExpandableBody";
import { Icon } from "./ui/Icon";
import { NoteHeader } from "./ui/NoteHeader";
import { NoteMeta } from "./ui/NoteMeta";
import type { DisplayMode, ViewOptions } from "./view-options";
import { toggled, ViewState } from "./view-state";

export interface FeedNavigation {
  move: (direction: Direction) => void;
}

interface FeedReactViewProps {
  ref: Ref<FeedNavigation>;
  latest: FeedSource;
  options: ViewOptions;
  state: ViewState;
  onStateChange: (state: ViewState) => void;
  onModeChange: (mode: DisplayMode) => void;
  onReply: (root: TFile, repliedTo: TFile) => void;
  scrollElement: HTMLElement;
}

export function FeedReactView({
  ref,
  latest,
  options,
  state,
  onStateChange,
  onModeChange,
  onReply,
  scrollElement,
}: FeedReactViewProps) {
  const enqueue = useMemo(
    () => createEditorQueue(scrollElement.win),
    [scrollElement],
  );
  const { source, pressedKey, pinnedFile, pinNote } = useStableOrder(
    latest,
    scrollElement,
  );

  const rows = useMemo(
    () =>
      buildRows<TFile>(source.groups, {
        idOf: getStableFileId,
        collapsedNotes: state.collapsedNotes,
        collapsedGroups: state.collapsedGroups,
        parentOf: source.parentOf,
      }),
    [source, state],
  );
  const [awaitedKey, setAwaitedKey] = useState<string | null>(null);
  const crossing = useMemo(() => new CaretCrossing(setAwaitedKey), []);
  useLayoutEffect(() => crossing.setRows(rows), [crossing, rows]);

  const mode = options.displayMode;
  const maxHeight = mode === "reading" ? options.readingMaxHeight : 0;
  const { list, mounted, first, hold, indexOf, measureRows } = useFeedList({
    rows,
    scrollElement,
    pinnedKey: pinnedFile && `n:${getStableFileId(pinnedFile)}`,
    pressedKey,
    awaitedKey,
    layout: `${mode}:${maxHeight}:${options.displayAsCards}`,
    // A note that gets cut is shown from its title.
    maxOffset: (row) =>
      maxHeight &&
      row.kind === "note" &&
      !state.expandedBodies.has(getStableFileId(row.file))
        ? maxHeight
        : Infinity,
  });

  const changeState = (key: string, next: ViewState, closing: boolean) => {
    const item = list.measurementsCache[indexOf(key) ?? -1];
    // Closing a tall row would otherwise leave the viewport in unrelated notes.
    if (closing && item && item.start < scrollElement.scrollTop) hold(key, 0);
    onStateChange(next);
  };

  const toggle = (
    set: "collapsedNotes" | "expandedBodies",
    key: string,
    file: TFile,
  ) => {
    const id = getStableFileId(file);
    changeState(
      key,
      { ...state, [set]: toggled(state[set], id) },
      state[set].has(id) === (set === "expandedBodies"),
    );
  };

  // Do not wait a frame for ResizeObserver after the user opens or closes a row.
  useLayoutEffect(measureRows, [measureRows, state]);

  useImperativeHandle(
    ref,
    () => ({
      move(direction) {
        // list.range can already include sizes that are not on screen yet, so
        // start from the row whose title the user sees.
        const index = nextNoteIndex(rows, first, direction);
        if (index === null) {
          if (direction < 0) scrollElement.scrollTop = 0;
          return;
        }
        hold(rows[index].key, 0);
        scrollElement.scrollTop = list.measurementsCache[index].start;
      },
    }),
    [list, rows, first, hold, scrollElement],
  );

  if (!rows.length) {
    return <div className="bases-live-feed-empty">No notes to display</div>;
  }

  const current = rows[currentNoteIndex(rows, first) ?? -1];
  return (
    <>
      <div className="bases-live-feed-sticky-header">
        <span className="bases-live-feed-sticky-title">
          {current?.kind === "note"
            ? current.file.basename
            : "All groups are collapsed"}
        </span>
        <button
          type="button"
          className="clickable-icon bases-live-feed-mode"
          aria-pressed={mode === "reading"}
          aria-label="Reading view"
          onClick={() => onModeChange(mode === "reading" ? "live" : "reading")}
        >
          <Icon
            name={mode === "reading" ? "lucide-book-open" : "lucide-edit-3"}
          />
        </button>
      </div>
      <div
        className={`bases-live-feed-list${options.displayAsCards ? " is-card-layout" : ""}`}
        style={{ height: list.getTotalSize() }}
      >
        {mounted.map(({ item, row }) => {
          const { key } = row;
          return (
            <div
              className={`bases-live-feed-list-item is-${row.kind}${row.kind === "note" && row.depth ? " is-reply" : ""}`}
              key={key}
              data-index={item.index}
              data-key={key}
              ref={list.measureElement}
              style={
                {
                  top: item.start,
                  "--bases-live-feed-estimate": `${item.size}px`,
                } as CSSProperties
              }
            >
              {row.kind === "group" ? (
                <GroupHeader
                  label={row.label}
                  count={row.count}
                  collapsed={row.collapsed}
                  onToggle={() =>
                    changeState(
                      key,
                      {
                        ...state,
                        collapsedGroups: toggled(
                          state.collapsedGroups,
                          row.groupId,
                        ),
                      },
                      !row.collapsed,
                    )
                  }
                />
              ) : (
                <div className="bases-live-feed-card">
                  <NoteHeader
                    file={row.file}
                    collapsed={row.collapsed}
                    onToggle={() => toggle("collapsedNotes", key, row.file)}
                    replyCount={row.replyCount}
                    onReply={
                      options.enableThreads
                        ? () => onReply(row.root, row.file)
                        : undefined
                    }
                  >
                    <NoteMeta file={row.file} options={options} />
                  </NoteHeader>
                  {!row.collapsed && (
                    <div
                      className="bases-live-feed-entry-content"
                      onFocusCapture={(event) =>
                        pinNote(row.file, row.groupId, event.currentTarget)
                      }
                    >
                      <ExpandableBody
                        maxHeight={maxHeight}
                        expanded={state.expandedBodies.has(
                          getStableFileId(row.file),
                        )}
                        onToggle={() => toggle("expandedBodies", key, row.file)}
                      >
                        <FeedNote
                          file={row.file}
                          rowKey={key}
                          crossing={crossing}
                          showProperties={options.showProperties}
                          mode={mode}
                          scrolling={list.isScrolling}
                          enqueue={enqueue}
                        />
                      </ExpandableBody>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
