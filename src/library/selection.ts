/** Multi-select helpers for the library list. Selections are plain Sets of track ids. */

export function toggleSelected(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** True when every visible row is selected (and there is at least one). */
export function allSelected(selected: ReadonlySet<string>, visibleIds: string[]): boolean {
  return visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
}

/**
 * The "Select all" button: selects every visible row, or clears them if they
 * are already all selected. Rows hidden by the current search are left alone.
 */
export function toggleSelectAll(selected: ReadonlySet<string>, visibleIds: string[]): Set<string> {
  const next = new Set(selected);
  if (allSelected(selected, visibleIds)) visibleIds.forEach((id) => next.delete(id));
  else visibleIds.forEach((id) => next.add(id));
  return next;
}

/** Only the selected ids that are still visible, so a delete never touches rows the KJ cannot see. */
export function visibleSelection(selected: ReadonlySet<string>, visibleIds: string[]): string[] {
  return visibleIds.filter((id) => selected.has(id));
}
