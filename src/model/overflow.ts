/** Two thresholds, so a height near the limit does not flicker. */
export const CLAMP_MARGIN = 24;

export function nextClamped(
  previous: boolean,
  height: number,
  max: number,
): boolean {
  if (max <= 0 || height <= max) return false;
  if (height > max + CLAMP_MARGIN) return true;
  return previous;
}
