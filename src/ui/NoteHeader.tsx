import { Menu, TFile } from "obsidian";
import type { ReactNode } from "react";
import { useApp } from "../hooks";
import { Icon } from "./Icon";

interface NoteHeaderProps {
  file: TFile;
  collapsed: boolean;
  onToggle: () => void;
  replyCount: number;
  /** Omitted while threads are off. */
  onReply?: () => void;
  children?: ReactNode;
}

export function NoteHeader({
  file,
  collapsed,
  onToggle,
  replyCount,
  onReply,
  children,
}: NoteHeaderProps) {
  const app = useApp();
  return (
    <div
      className="bases-live-feed-entry-header"
      onContextMenu={(event) => {
        event.preventDefault();
        const menu = Menu.forEvent(event.nativeEvent);
        app.workspace.handleLinkContextMenu(menu, file.path, "");
        menu.addSeparator();
        menu.addItem((item) =>
          item
            .setTitle("Delete file")
            .setIcon("trash")
            .setWarning(true)
            .onClick(async () => {
              if (await app.fileManager.promptForDeletion(file)) {
                await app.fileManager.trashFile(file);
              }
            }),
        );
      }}
    >
      <div className="bases-live-feed-entry-heading">
        <button
          type="button"
          className="clickable-icon bases-live-feed-toggle"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? "Expand" : "Collapse"} note: ${file.basename}`}
          onClick={onToggle}
        >
          <Icon
            name={collapsed ? "lucide-chevron-right" : "lucide-chevron-down"}
          />
        </button>
        <span role="heading" aria-level={3}>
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
        </span>
        {replyCount > 0 && (
          <span className="bases-live-feed-count">
            {replyCount} {replyCount === 1 ? "reply" : "replies"}
          </span>
        )}
        {onReply && (
          <button
            type="button"
            className="clickable-icon bases-live-feed-toggle bases-live-feed-end"
            aria-label={`Reply to note: ${file.basename}`}
            onClick={onReply}
          >
            <Icon name="lucide-reply" />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
