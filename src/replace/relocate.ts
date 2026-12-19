/**
 * Where the region [start, end) of `before` is in `after`, when the two differ by one edit (their
 * common prefix and suffix are untouched). An edit before the region shifts it, one after it leaves it
 * alone, one inside it or touching it makes the region grow to cover the edit.
 */
export function relocate(before: string, after: string, start: number, end: number): [number, number] {
  const delta = after.length - before.length;
  // Along repeated characters an edit can sit in several places ("ab|" + " x" + " cd" = "ab" + " x|" + " cd"):
  // try it as far right and as far left as it goes; if one of them touches the region, it is the user's
  // edit of the region (typing at the end of our result is the common case).
  const places = [common(before, after, true), common(before, after, false)];
  const touching = places.find(([prefix, suffix]) => prefix <= end && before.length - suffix >= start);
  if (touching) return [Math.min(start, touching[0]), Math.max(end + delta, after.length - touching[1])];
  return places[0][0] > end ? [start, end] : [start + delta, end + delta];
}

/** [common prefix, common suffix] of `a` and `b` that do not overlap; the one named first is taken as long as it goes. */
function common(a: string, b: string, prefixFirst: boolean): [number, number] {
  const shorter = Math.min(a.length, b.length);
  const prefix = (max: number) => {
    let n = 0;
    while (n < max && a[n] === b[n]) n++;
    return n;
  };
  const suffix = (max: number) => {
    let n = 0;
    while (n < max && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
    return n;
  };
  if (prefixFirst) {
    const p = prefix(shorter);
    return [p, suffix(shorter - p)];
  }
  const s = suffix(shorter);
  return [prefix(shorter - s), s];
}
