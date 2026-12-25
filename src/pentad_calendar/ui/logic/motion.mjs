// Expressive motion tokens. Two families:
// - spatial moves things (position, size, a marker gliding along a track). It starts quickly and
//   may settle with a small overshoot, so a panel or a marker feels thrown rather than slid.
// - effects changes colour and opacity. It never overshoots: a colour past its target is a wrong colour.
// Each speed pairs a cubic Bézier curve (Qt's BezierSpline list: c1x c1y c2x c2y 1 1) with a
// duration in ms. The values follow Material 3's published expressive motion scheme.
export const expressive = Object.freeze({
  fastSpatial: Object.freeze({ curve: Object.freeze([0.42, 1.67, 0.21, 0.9, 1, 1]), duration: 350 }),
  defaultSpatial: Object.freeze({ curve: Object.freeze([0.38, 1.21, 0.22, 1, 1, 1]), duration: 500 }),
  slowSpatial: Object.freeze({ curve: Object.freeze([0.39, 1.29, 0.35, 0.98, 1, 1]), duration: 650 }),
  fastEffects: Object.freeze({ curve: Object.freeze([0.31, 0.94, 0.34, 1, 1, 1]), duration: 150 }),
  defaultEffects: Object.freeze({ curve: Object.freeze([0.34, 0.8, 0.34, 1, 1, 1]), duration: 200 }),
  slowEffects: Object.freeze({ curve: Object.freeze([0.34, 0.88, 0.34, 1, 1, 1]), duration: 300 }),
});

// Progress of a BezierSpline curve at time fraction x (0..1), as Qt evaluates it.
export function sampleCurve(curve, x) {
  const [x1, y1, x2, y2] = curve;
  const t0 = Math.min(1, Math.max(0, x));
  let low = 0;
  let high = 1;
  for (let step = 0; step < 48; ++step) {
    const t = (low + high) / 2;
    const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
    if (bx < t0) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}

// The largest value the curve reaches, 1 when it does not overshoot.
export function curvePeak(curve, samples = 400) {
  let peak = 1;
  for (let i = 0; i <= samples; ++i) peak = Math.max(peak, sampleCurve(curve, i / samples));
  return peak;
}

// A number on its way from `from` to `to` along a curve: where it is `elapsed` ms into `duration` ms.
// `done` once the time is up (or there is none), and then the value is `to` exactly.
export function easedValue(from, to, elapsed, duration, curve) {
  if (!(duration > 0) || !(elapsed < duration)) return { value: to, done: true };
  if (!(elapsed > 0)) return { value: from, done: false };
  return { value: from + (to - from) * sampleCurve(curve, elapsed / duration), done: false };
}
