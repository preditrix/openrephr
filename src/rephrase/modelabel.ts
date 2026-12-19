/** Short form of a mode name for the mini-window's button: the first word, "…" if there are more. */
export function shortModeLabel(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first}…` : first;
}
