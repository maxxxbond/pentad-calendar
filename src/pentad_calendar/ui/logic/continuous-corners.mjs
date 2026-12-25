export const attachedSurfaceGeometry = Object.freeze({
  shoulder: 32,
  radius: 32,
  rim: 4,
});

export function surfaceGeometry(width, height, radius, shoulder = 0, join = 0) {
  if (![width, height, radius, shoulder, join].every(Number.isFinite)
      || [width, height, radius, shoulder, join].some(value => value < 0)) {
    throw new TypeError("Surface geometry must contain finite nonnegative dimensions");
  }
  let r = shoulder > 0 ? radius : Math.min(radius, width / 2, height / 2);
  let s = shoulder;
  const j = Math.min(join, height);
  if (s > 0) {
    const scale = Math.min(1, width / (2 * (r + s)), (height - j) / (r + s));
    r *= scale;
    s *= scale;
  }
  if (width === 0 || height === 0) return { radius: 0, shoulder: 0, join: 0, bodyWidth: 0, path: "" };
  let d = s > 0 ? "M 0 0" : `M ${r} 0`;
  const curve = { curveTo: (...points) => { d += " C " + points.join(" "); } };
  const corner = (start, size, entry, exit) => continuousCorner(curve, start, size, entry, exit);
  if (s > 0) {
    d += ` L ${width} 0 L ${width} ${j}`;
    corner([width, j], s, [-1, 0], [0, 1]);
    d += ` L ${width - s} ${height - r}`;
    corner([width - s, height - r], r, [0, 1], [-1, 0]);
    d += ` L ${s + r} ${height}`;
    corner([s + r, height], r, [-1, 0], [0, -1]);
    d += ` L ${s} ${j + s}`;
    corner([s, j + s], s, [0, -1], [-1, 0]);
  } else {
    d += ` L ${width - r} 0`;
    corner([width - r, 0], r, [1, 0], [0, 1]);
    d += ` L ${width} ${height - r}`;
    corner([width, height - r], r, [0, 1], [-1, 0]);
    d += ` L ${r} ${height}`;
    corner([r, height], r, [-1, 0], [0, -1]);
    d += ` L 0 ${r}`;
    corner([0, r], r, [0, -1], [1, 0]);
  }
  return { radius: r, shoulder: s, join: j, bodyWidth: width - 2 * s, path: d + " Z" };
}

// The open notch: the lit item of the row on the bar is the top of a tab, and the card hangs from it
// like a folder from its tab, in one colour and one outline. Both windows draw this same outline (the
// island the part above the bar's edge, the panel the rest), so their lines meet. y 0 is the top of the
// tab; the tab is `tabHeight` tall with continuous upper corners of half that, and the card's top lies
// `gap` under the tab's foot. The joins follow the concentric rule for concave joins: each is the
// neighbouring item's radius plus the gap, so it shares the centre of the next item's lower corner and
// the gap stays even round it (an item `gap` to the side, the card `gap` below). Where the tab is too
// near a side of the card the join and then the card's top corner shrink; a tab flush with a side runs
// straight into it. The card's corners are continuous, `radius`.
export function notchGeometry(width, height, radius, tabX, tabWidth, tabHeight, gap) {
  if (![width, height, radius, tabX, tabWidth, tabHeight, gap].every(Number.isFinite)
      || [width, height, radius, tabWidth, tabHeight, gap].some(value => value < 0)) {
    throw new TypeError("Notch geometry must contain finite dimensions");
  }
  const top = tabHeight + gap;
  if (width === 0 || height <= top) return { path: "", cardTop: top, joinLeft: 0, joinRight: 0 };
  const x0 = Math.max(0, Math.min(width, tabX));
  const x1 = Math.max(x0, Math.min(width, tabX + tabWidth));
  const tabRadius = Math.min(tabHeight / 2, (x1 - x0) / 2);
  const r = Math.min(radius, width / 2, (height - top) / 2);
  const join = tabRadius + gap;
  // A join takes what room the side leaves; the card's top corner takes the rest.
  const joinLeft = Math.min(join, x0);
  const joinRight = Math.min(join, width - x1);
  const leftRadius = Math.min(r, Math.max(0, x0 - joinLeft));
  const rightRadius = Math.min(r, Math.max(0, width - x1 - joinRight));
  let d = `M ${x0} ${tabRadius}`;
  const curve = { curveTo: (...points) => { d += " C " + points.join(" "); } };
  const corner = (start, size, entry, exit) => continuousCorner(curve, start, size, entry, exit);
  corner([x0, tabRadius], tabRadius, [0, -1], [1, 0]);
  d += ` L ${x1 - tabRadius} 0`;
  corner([x1 - tabRadius, 0], tabRadius, [1, 0], [0, 1]);
  d += ` L ${x1} ${top - joinRight}`;
  if (joinRight > 0) corner([x1, top - joinRight], joinRight, [0, 1], [1, 0]);
  d += ` L ${width - rightRadius} ${top}`;
  if (rightRadius > 0) corner([width - rightRadius, top], rightRadius, [1, 0], [0, 1]);
  d += ` L ${width} ${height - r}`;
  corner([width, height - r], r, [0, 1], [-1, 0]);
  d += ` L ${r} ${height}`;
  corner([r, height], r, [-1, 0], [0, -1]);
  d += ` L 0 ${top + leftRadius}`;
  if (leftRadius > 0) corner([0, top + leftRadius], leftRadius, [0, -1], [1, 0]);
  d += ` L ${x0 - joinLeft} ${top}`;
  if (joinLeft > 0) corner([x0 - joinLeft, top], joinLeft, [1, 0], [0, -1]);
  d += ` L ${x0} ${tabRadius}`;
  return { path: d + " Z", cardTop: top, joinLeft, joinRight };
}

// How far in from each side of the card the row of a notch starts, so the outermost tab still gets a
// whole join and the card a whole top corner beside it.
export function notchRowInset(radius, tabHeight, gap) {
  return radius + tabHeight / 2 + gap;
}

export function continuousCorner(context, start, radius, entry, exit) {
  if (!context || typeof context.curveTo !== "function") {
    throw new TypeError("Corner context must provide curveTo");
  }
  if (
    !Array.isArray(start) || start.length !== 2 ||
    !Array.isArray(entry) || entry.length !== 2 ||
    !Array.isArray(exit) || exit.length !== 2 ||
    ![...start, ...entry, ...exit, radius].every(Number.isFinite) || radius < 0
  ) {
    throw new TypeError("Corner geometry must contain finite coordinates and a nonnegative radius");
  }
  const point = (x, y) => [
    start[0] + radius * (entry[0] * x + exit[0] * y),
    start[1] + radius * (entry[1] * x + exit[1] * y),
  ];
  context.curveTo(...point(0.12, 0), ...point(0.56, 0), ...point(0.78, 0.22));
  context.curveTo(...point(1, 0.44), ...point(1, 0.88), ...point(1, 1));
}

// Arc length of one continuous corner of unit radius, sampled once from its two cubics.
const unitCornerLength = (() => {
  const segments = [];
  continuousCorner({ curveTo: (...points) => segments.push(points) }, [0, 0], 1, [1, 0], [0, 1]);
  let length = 0;
  let from = [0, 0];
  for (const [x1, y1, x2, y2, x3, y3] of segments) {
    const start = from;
    for (let step = 1; step <= 64; step += 1) {
      const t = step / 64, u = 1 - t;
      const point = [
        u * u * u * start[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        u * u * u * start[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
      ];
      length += Math.hypot(point[0] - from[0], point[1] - from[1]);
      from = point;
    }
  }
  return length;
})();

// Perimeter of a plain surfaceGeometry contour (no shoulder), for laying dashes along it.
export function surfaceLength(width, height, radius) {
  if (!(width > 0) || !(height > 0)) return 0;
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return 2 * (width + height) - 8 * r + 4 * unitCornerLength * r;
}

// Stretches a dash period so a whole number of dashes closes the contour, leaving no stub at the seam.
export function evenDashPeriod(length, period) {
  if (!(length > 0) || !(period > 0)) return period;
  return length / Math.max(1, Math.round(length / period));
}

// A true capsule (semicircular ends) and its perimeter. Bar-sized pills read as rounded
// rectangles with continuous corners, so pill rims use this instead.
export function capsuleGeometry(width, height) {
  if (!(width > 0) || !(height > 0)) return { path: "", length: 0 };
  const r = Math.min(width, height) / 2;
  const length = 2 * (width + height) - 8 * r + 2 * Math.PI * r;
  if (width >= height) {
    return { length, path: `M ${r} 0 L ${width - r} 0 A ${r} ${r} 0 0 1 ${width - r} ${height}`
      + ` L ${r} ${height} A ${r} ${r} 0 0 1 ${r} 0 Z` };
  }
  return { length, path: `M ${width} ${r} L ${width} ${height - r} A ${r} ${r} 0 0 1 0 ${height - r}`
    + ` L 0 ${r} A ${r} ${r} 0 0 1 ${width} ${r} Z` };
}

// A side panel flush with a screen edge: square on the screen's side, continuous corners of `radius`
// on the side that faces the middle of the screen (`side` is the screen edge it stands on), the
// bottom one only when `roundBottom` (a panel that ends above the screen's bottom edge).
export function sidePanelGeometry(width, height, radius, side = "left", roundBottom = false) {
  if (![width, height, radius].every(Number.isFinite) || [width, height, radius].some(value => value < 0)) {
    throw new TypeError("Side panel geometry must contain finite nonnegative dimensions");
  }
  if (width === 0 || height === 0) return { radius: 0, path: "" };
  const r = Math.min(radius, width, roundBottom ? height / 2 : height);
  let d = "";
  const curve = { curveTo: (...points) => { d += " C " + points.join(" "); } };
  if (side === "left") {
    d = `M 0 0 L ${width - r} 0`;
    continuousCorner(curve, [width - r, 0], r, [1, 0], [0, 1]);
    if (roundBottom) {
      d += ` L ${width} ${height - r}`;
      continuousCorner(curve, [width, height - r], r, [0, 1], [-1, 0]);
    } else {
      d += ` L ${width} ${height}`;
    }
    return { radius: r, path: d + ` L 0 ${height} Z` };
  }
  d = `M ${r} 0 L ${width} 0 L ${width} ${height}`;
  if (roundBottom) {
    d += ` L ${r} ${height}`;
    continuousCorner(curve, [r, height], r, [-1, 0], [0, -1]);
  } else {
    d += ` L 0 ${height}`;
  }
  d += ` L 0 ${r}`;
  continuousCorner(curve, [0, r], r, [0, -1], [1, 0]);
  return { radius: r, path: d + " Z" };
}
