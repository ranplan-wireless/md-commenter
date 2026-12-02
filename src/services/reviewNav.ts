// Ranplan change (2026, 0.2.2): stepping through a file's comments in document order.
import { ReviewThread } from "./adoClient";

/** Line threads in document order: by first line, then last line, then id. */
export function orderThreads(threads: ReviewThread[]): ReviewThread[] {
  return threads
    .filter((th) => th.scope === "line")
    .slice()
    .sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine || a.id - b.id);
}

/**
 * The thread one step before (dir -1) or after (dir 1) the current position, or undefined at either end.
 * The position is the selected thread when there is one; otherwise the open block (its first and last
 * line), stepping to the nearest thread outside it; otherwise the start (dir 1) or end (dir -1) of the file.
 */
export function stepThread(
  ordered: ReviewThread[],
  dir: 1 | -1,
  selectedId?: number | null,
  block?: { startLine: number; endLine: number } | null
): ReviewThread | undefined {
  if (selectedId != null) {
    const i = ordered.findIndex((th) => th.id === selectedId);
    if (i >= 0) return ordered[i + dir];
  }
  if (block) {
    return dir === 1
      ? ordered.find((th) => th.startLine > block.endLine)
      : [...ordered].reverse().find((th) => th.startLine < block.startLine);
  }
  return dir === 1 ? ordered[0] : ordered[ordered.length - 1];
}
