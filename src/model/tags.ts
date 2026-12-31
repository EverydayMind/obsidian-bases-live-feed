export function uniqueTags(
  tags: readonly string[] | null | undefined,
): string[] {
  const seen = new Set<string>();
  return (tags ?? []).filter((tag) => {
    const key = tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
