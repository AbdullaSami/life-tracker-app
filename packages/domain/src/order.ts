/**
 * Your own order (drag and drop) for a project's tasks, milestones and payments.
 * Each kind keeps one order per project; a screen may show only part of it (open tasks, this week's done ones).
 */

/** Lower sortOrder first. Array.prototype.sort is stable, so ties keep the order they came in. (A copy cached before sortOrder existed counts as 0.) */
export const bySortOrder = <T extends { sortOrder: number }>(a: T, b: T): number => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

/** `ids` with `id` moved to index `to` of the list without it (clamped to the ends). */
export function moveId(ids: readonly string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  if (rest.length === ids.length) return [...ids];
  const at = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/**
 * The whole order after part of it was rearranged: the ids in `reordered` take the places they held in `all`,
 * in their new order, and every other id stays where it was. Ids not in `all`, and repeats, are ignored.
 */
export function mergeOrder(all: readonly string[], reordered: readonly string[]): string[] {
  const known = new Set(all);
  const seen = new Set<string>();
  const moved = reordered.filter((id) => known.has(id) && !seen.has(id) && (seen.add(id), true));
  let k = 0;
  return all.map((id) => (seen.has(id) ? moved[k++]! : id));
}

/**
 * A task dropped into a board column, where the column may hold other projects' tasks too.
 * `projectOrder` is its project's tasks in order; `column` is the column top to bottom after the drop, the task included.
 * It goes just before the next task of its project below it, or just after the closest one above it.
 * With no task of its project in the column, the order stays as it was.
 */
export function placeInProject(projectOrder: readonly string[], column: readonly { id: string; projectId: string | null }[], id: string): string[] {
  const at = column.findIndex((t) => t.id === id);
  const project = column[at]?.projectId;
  if (at < 0 || !project) return [...projectOrder];
  const rest = projectOrder.filter((x) => x !== id);
  const below = column.slice(at + 1).find((t) => t.projectId === project && rest.includes(t.id));
  if (below) return moveId(projectOrder, id, rest.indexOf(below.id));
  const above = column
    .slice(0, at)
    .reverse()
    .find((t) => t.projectId === project && rest.includes(t.id));
  if (above) return moveId(projectOrder, id, rest.indexOf(above.id) + 1);
  return [...projectOrder];
}
