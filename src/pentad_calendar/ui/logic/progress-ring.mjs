// The arcs of a progress ring split into one segment per job in a queue.
//
// The ring takes turns between two views: the job that runs, as the whole ring filling, and the queue,
// as one segment per job with the running job's segment first. `split` (0..1) moves between them: at 0
// the first segment is the whole ring and the others have no length; at 1 every segment has the same
// length with a gap between them. Angles are in degrees, clockwise from three o'clock, the first
// segment starting at twelve.

// The most segments a ring is split into; a longer queue still shows this many.
export const MAX_SEGMENTS = 8;
// The gap between two segments when fully split, wide enough to stay open under round line caps.
export const SEGMENT_GAP = 22;
// How long each view stays before the ring turns to the other one.
export const PROGRESS_VIEW_MS = 4000;
export const QUEUE_VIEW_MS = 2500;

export function segmentCount(count) {
  const value = Math.floor(Number(count) || 0);
  return Math.max(1, Math.min(MAX_SEGMENTS, value));
}

// [{ start, sweep }] for each segment, the running job's first.
export function ringSegments(count, split = 1, gap = SEGMENT_GAP) {
  const n = segmentCount(count);
  if (n === 1) return [{ start: -90, sweep: 360 }];
  const s = Math.max(0, Math.min(1, Number(split) || 0));
  const g = gap * s;
  const first = 360 - s * (360 - 360 / n) - g;
  const rest = Math.max(0, (360 - first - n * g) / (n - 1));
  const start = -90 + g / 2;
  const list = [{ start, sweep: first }];
  for (let k = 1; k < n; k++) list.push({ start: start + first + g + (k - 1) * (rest + g), sweep: rest });
  return list;
}
