// Small pure helpers shared by the page targets (no subject object: text in, text out).

/** Text without any whitespace: line breaks turn into block/<br> nodes, so editors compare like this. */
export const squash = (s: string): string => s.replace(/\s+/g, '');

/** Whitespace-normalized text for comparing a selection with Chrome's `selectionText`. */
export const normalizeWs = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Viewport rect of a range: its bounds, else its first line box, else its container element. */
export function rangeRect(range: Range): DOMRect | null {
  const r = range.getBoundingClientRect();
  if (r.width || r.height) return r;
  const first = range.getClientRects()[0];
  if (first) return first;
  const node = range.commonAncestorContainer;
  return (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect() ?? null;
}
