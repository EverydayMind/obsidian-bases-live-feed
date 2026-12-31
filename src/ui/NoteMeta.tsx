import { getAllTags, TFile } from "obsidian";
import { useApp } from "../hooks";
import { uniqueTags } from "../model/tags";
import type { ViewOptions } from "../view-options";

const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const moment = new Intl.DateTimeFormat(undefined, {
  dateStyle: "full",
  timeStyle: "medium",
});

function DateItem({ label, time }: { label: string; time: number }) {
  return (
    <span title={`${label}: ${moment.format(time)}`}>
      {label}{" "}
      <time dateTime={new Date(time).toISOString()}>{day.format(time)}</time>
    </span>
  );
}

/**
 * Reads the file's cached data on every render. Bases updates the feed after
 * a save, a property change and a rename, so no subscription is needed.
 */
export function NoteMeta({
  file,
  options,
}: {
  file: TFile;
  options: ViewOptions;
}) {
  const app = useApp();
  const { showCreated, showModified, showTags } = options;
  const cache = showTags ? app.metadataCache.getFileCache(file) : null;
  const tags = uniqueTags(cache && getAllTags(cache));
  if (!showCreated && !showModified && !tags.length) return null;
  return (
    <div className="bases-live-feed-meta">
      {showCreated && <DateItem label="Created" time={file.stat.ctime} />}
      {showModified && <DateItem label="Modified" time={file.stat.mtime} />}
      {tags.map((tag) => (
        <span className="bases-live-feed-tag" key={tag}>
          {tag}
        </span>
      ))}
    </div>
  );
}
