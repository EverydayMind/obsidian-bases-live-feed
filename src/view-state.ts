/** What the user opened or closed. Kept in memory for each view name. */
export interface ViewState {
  collapsedNotes: ReadonlySet<string>;
  collapsedGroups: ReadonlySet<string>;
  /** Notes shown in full although the view limits their height. */
  expandedBodies: ReadonlySet<string>;
}

export const EMPTY_VIEW_STATE: ViewState = {
  collapsedNotes: new Set(),
  collapsedGroups: new Set(),
  expandedBodies: new Set(),
};

export function toggled(set: ReadonlySet<string>, id: string) {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** Forgets notes that left the results. Returns the same object if none did. */
export function keepNotes(
  state: ViewState,
  presentIds: () => ReadonlySet<string>,
): ViewState {
  const { collapsedNotes, expandedBodies } = state;
  if (!collapsedNotes.size && !expandedBodies.size) return state;
  const present = presentIds();
  const keep = (ids: ReadonlySet<string>) =>
    new Set([...ids].filter((id) => present.has(id)));
  const next = {
    ...state,
    collapsedNotes: keep(collapsedNotes),
    expandedBodies: keep(expandedBodies),
  };
  return next.collapsedNotes.size === collapsedNotes.size &&
    next.expandedBodies.size === expandedBodies.size
    ? state
    : next;
}
