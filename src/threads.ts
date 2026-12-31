import { App, parseLinktext, TFile } from "obsidian";
import type { ParentOf } from "./stable-order";

export const PARENT_PROPERTY = "live_feed_parent";

/** Resolves reply links from the metadata cache, once per file and update. */
export function parentResolver(app: App): ParentOf {
  const known = new Map<TFile, TFile | null>();
  return (file) => {
    let parent = known.get(file);
    if (parent === undefined) {
      parent = findParent(app, file);
      known.set(file, parent);
    }
    return parent;
  };
}

function findParent({ metadataCache }: App, file: TFile): TFile | null {
  // Only links count. A list uses its first item.
  const link = metadataCache
    .getFileCache(file)
    ?.frontmatterLinks?.find(
      ({ key }) => key === PARENT_PROPERTY || key === `${PARENT_PROPERTY}.0`,
    );
  if (!link) return null;
  const { path } = parseLinktext(link.link);
  return metadataCache.getFirstLinkpathDest(path, file.path);
}
