// Shape morphing: one outline flowing into another instead of being swapped for it.
//
// An outline is a closed run of cubic Bézier curves, built from a polygon whose corners are
// rounded with circular arcs. Two outlines are morphed the way Material's shape library does it:
// 1. measure both by arc length, so every point has a progress 0..1 around its outline;
// 2. pair their corners (nearest first, never crossing), so a corner travels to a corner and
//    not to the middle of an edge;
// 3. cut both outlines at each other's curve joints, which leaves the same number of curves
//    on each side, pair by pair;
// 4. the frame in between is a plain linear mix of the control points.
// Steps 1–3 run once per pair of shapes and are cached; a frame costs one pass over a few
// dozen numbers. The mix may run past 0..1, so a spring that overshoots bends the shape a
// little too far and lets it settle.
//
// A glyph is a list of outlines drawn as one figure (pause is two bars). Two glyphs morph
// outline by outline, so both need the same number of outlines.

// Springs as [stiffness, damping] for unit mass, from Material 3's expressive spatial tokens:
// fast is stiffness 800 with damping ratio 0.6, default is 380 with 0.8 (damping = 2·ratio·√stiffness).
export const morphSprings = Object.freeze({
    shape: Object.freeze([800, 34]),    // small glyphs and dots: quick, one visible overshoot
    calm: Object.freeze([380, 31]),     // larger shapes: slower, barely overshoots
    lead: Object.freeze([1000, 57]),    // the edge of a marker that runs ahead to the new place
    trail: Object.freeze([420, 33]),    // the edge that lets go late and catches up
});

const tiny = 1e-9;

function wrap(x) {
    return ((x % 1) + 1) % 1;
}

// Signed circular difference in (-0.5, 0.5].
function nearest(x) {
    const w = wrap(x);
    return w > 0.5 ? w - 1 : w;
}

function cubicLength(c) {
    let length = 0;
    let px = c[0];
    let py = c[1];
    for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const m = 1 - t;
        const x = m * m * m * c[0] + 3 * m * m * t * c[2] + 3 * m * t * t * c[4] + t * t * t * c[6];
        const y = m * m * m * c[1] + 3 * m * m * t * c[3] + 3 * m * t * t * c[5] + t * t * t * c[7];
        length += Math.hypot(x - px, y - py);
        px = x;
        py = y;
    }
    return length;
}

// The part of a cubic between parameters t0 and t1 (de Casteljau, both ends).
function cubicSlice(c, t0, t1) {
    if (t0 <= 0 && t1 >= 1) return c;
    const out = c.slice();
    const split = function (t, keepFirst) {
        for (let axis = 0; axis < 2; axis++) {
            const p0 = out[axis];
            const p1 = out[2 + axis];
            const p2 = out[4 + axis];
            const p3 = out[6 + axis];
            const a = p0 + (p1 - p0) * t;
            const b = p1 + (p2 - p1) * t;
            const d = p2 + (p3 - p2) * t;
            const e = a + (b - a) * t;
            const f = b + (d - b) * t;
            const g = e + (f - e) * t;
            if (keepFirst) {
                out[2 + axis] = a;
                out[4 + axis] = e;
                out[6 + axis] = g;
            } else {
                out[axis] = g;
                out[2 + axis] = f;
                out[4 + axis] = d;
            }
        }
    };
    if (t1 < 1) split(t1, true);
    if (t0 > 0) split(t1 > 0 ? t0 / t1 : 0, false);
    return out;
}

// A closed outline from a polygon given clockwise on screen (y down), each corner rounded with
// an arc of `radius` (one number, or one per corner). A radius too large for its edges shrinks
// to what fits, so a rectangle with a huge radius is a capsule and a square is a circle. Sharp
// corners keep a hairline arc: a corner must have a curve of its own to open up while morphing.
export function roundedPolygon(points, radius = 0) {
    const n = points.length;
    if (n < 3) throw new TypeError("An outline needs at least three corners");
    let perimeter = 0;
    for (let i = 0; i < n; i++) {
        const a = points[i];
        const b = points[(i + 1) % n];
        perimeter += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const hairline = perimeter * 0.002;
    const cuts = [];
    for (let i = 0; i < n; i++) {
        const prev = points[(i + n - 1) % n];
        const p = points[i];
        const next = points[(i + 1) % n];
        const inLength = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        const outLength = Math.hypot(next[0] - p[0], next[1] - p[1]);
        if (inLength < tiny || outLength < tiny) throw new TypeError("An outline cannot repeat a corner");
        const din = [(p[0] - prev[0]) / inLength, (p[1] - prev[1]) / inLength];
        const dout = [(next[0] - p[0]) / outLength, (next[1] - p[1]) / outLength];
        const turn = Math.acos(Math.max(-1, Math.min(1, din[0] * dout[0] + din[1] * dout[1])));
        const wanted = Math.max(hairline, Number(Array.isArray(radius) ? radius[i] : radius) || 0);
        const reach = Math.tan(turn / 2);
        const cut = Math.min(wanted * reach, inLength / 2, outLength / 2);
        cuts.push({ p, din, dout, turn, cut, r: reach > tiny ? cut / reach : 0 });
    }
    const cubics = [];
    const corners = [];
    for (let i = 0; i < n; i++) {
        const corner = cuts[i];
        const sx = corner.p[0] - corner.din[0] * corner.cut;
        const sy = corner.p[1] - corner.din[1] * corner.cut;
        const ex = corner.p[0] + corner.dout[0] * corner.cut;
        const ey = corner.p[1] + corner.dout[1] * corner.cut;
        const first = cubics.length;
        if (corner.cut > tiny) {
            // Up to a quarter turn one cubic follows the arc closely; a sharper corner takes two.
            const pieces = corner.turn > Math.PI / 2 + 1e-6 ? 2 : 1;
            const handle = (4 / 3) * Math.tan(corner.turn / pieces / 4) * corner.r;
            if (pieces === 1) {
                cubics.push([sx, sy, sx + corner.din[0] * handle, sy + corner.din[1] * handle,
                    ex - corner.dout[0] * handle, ey - corner.dout[1] * handle, ex, ey]);
            } else {
                const side = corner.din[0] * corner.dout[1] - corner.din[1] * corner.dout[0] >= 0 ? 1 : -1;
                const cx = sx - side * corner.din[1] * corner.r;
                const cy = sy + side * corner.din[0] * corner.r;
                let bx = sx + ex - 2 * cx;
                let by = sy + ey - 2 * cy;
                const bl = Math.hypot(bx, by) || 1;
                bx /= bl;
                by /= bl;
                const mx = cx + bx * corner.r;
                const my = cy + by * corner.r;
                let tx = corner.din[0] + corner.dout[0];
                let ty = corner.din[1] + corner.dout[1];
                const tl = Math.hypot(tx, ty) || 1;
                tx /= tl;
                ty /= tl;
                cubics.push([sx, sy, sx + corner.din[0] * handle, sy + corner.din[1] * handle,
                    mx - tx * handle, my - ty * handle, mx, my]);
                cubics.push([mx, my, mx + tx * handle, my + ty * handle,
                    ex - corner.dout[0] * handle, ey - corner.dout[1] * handle, ex, ey]);
            }
        }
        corners.push({ first, count: cubics.length - first, x: corner.p[0], y: corner.p[1] });
        const after = cuts[(i + 1) % n];
        const lx = after.p[0] - after.din[0] * after.cut;
        const ly = after.p[1] - after.din[1] * after.cut;
        if (Math.hypot(lx - ex, ly - ey) > perimeter * 1e-6)
            cubics.push([ex, ey, ex + (lx - ex) / 3, ey + (ly - ey) / 3, ex + (lx - ex) * 2 / 3, ey + (ly - ey) * 2 / 3, lx, ly]);
    }
    return measured(cubics, corners);
}

function measured(cubics, corners) {
    const lengths = cubics.map(cubicLength);
    const total = lengths.reduce(function (sum, l) { return sum + l; }, 0);
    const starts = [];
    let run = 0;
    for (let i = 0; i < cubics.length; i++) {
        starts.push(run / total);
        run += lengths[i];
    }
    const spans = lengths.map(function (l) { return l / total; });
    const features = corners.filter(function (corner) { return corner.count > 0; }).map(function (corner) {
        let span = 0;
        for (let k = 0; k < corner.count; k++) span += spans[corner.first + k];
        return { progress: wrap(starts[corner.first] + span / 2), x: corner.x, y: corner.y };
    });
    return Object.freeze({ cubics, starts, spans, features });
}

// The area an outline encloses and the centre of that area, as { area, x, y }.
export function outlineMass(outline) {
    const points = [];
    for (const c of outline.cubics) {
        for (let i = 0; i < 12; i++) {
            const t = i / 12;
            const m = 1 - t;
            points.push([m * m * m * c[0] + 3 * m * m * t * c[2] + 3 * m * t * t * c[4] + t * t * t * c[6],
                m * m * m * c[1] + 3 * m * m * t * c[3] + 3 * m * t * t * c[5] + t * t * t * c[7]]);
        }
    }
    let doubled = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const q = points[(i + 1) % points.length];
        const cross = p[0] * q[1] - q[0] * p[1];
        doubled += cross;
        x += (p[0] + q[0]) * cross;
        y += (p[1] + q[1]) * cross;
    }
    return { area: Math.abs(doubled) / 2, x: x / (3 * doubled), y: y / (3 * doubled) };
}

// A circle is a square rounded all the way: four arcs, so its "corners" sit on the diagonals
// and pair naturally with the corners of whatever it turns into. `turn` (degrees, clockwise)
// moves them, for a shape whose own corners lie elsewhere.
export function circle(cx, cy, r, turn = 0) {
    const points = [];
    for (let k = 0; k < 4; k++) {
        const angle = (turn - 135 + 90 * k) * Math.PI / 180;
        points.push([cx + r * Math.SQRT2 * Math.sin(angle), cy - r * Math.SQRT2 * Math.cos(angle)]);
    }
    return roundedPolygon(points, r);
}

export function roundedRect(x, y, width, height, radius) {
    return roundedPolygon([[x, y], [x + width, y], [x + width, y + height], [x, y + height]], radius);
}

function cubicAt(shape, progress) {
    const count = shape.cubics.length;
    for (let i = 0; i < count; i++) {
        const offset = wrap(progress - shape.starts[i]);
        if (offset < shape.spans[i]) return i;
    }
    return count - 1;
}

// Corner pairs as [progressA, progressB], sorted by progressA and never crossing.
function pairCorners(a, b) {
    const candidates = [];
    for (let i = 0; i < a.features.length; i++)
        for (let j = 0; j < b.features.length; j++)
            candidates.push([Math.hypot(a.features[i].x - b.features[j].x, a.features[i].y - b.features[j].y), i, j]);
    candidates.sort(function (p, q) { return p[0] - q[0]; });
    const usedA = new Set();
    const usedB = new Set();
    let pairs = [];
    const inOrder = function (list) {
        if (list.length < 2) return true;
        let descents = 0;
        for (let k = 0; k < list.length; k++) {
            const here = list[k];
            const next = list[(k + 1) % list.length];
            if (Math.abs(nearest(next[0] - here[0])) < 1e-4 || Math.abs(nearest(next[1] - here[1])) < 1e-4) return false;
            if (next[1] < here[1]) descents++;
        }
        return descents === 1;
    };
    for (const [, i, j] of candidates) {
        if (usedA.has(i) || usedB.has(j)) continue;
        const trial = pairs.concat([[a.features[i].progress, b.features[j].progress]])
            .sort(function (p, q) { return p[0] - q[0]; });
        if (!inOrder(trial)) continue;
        pairs = trial;
        usedA.add(i);
        usedB.add(j);
    }
    if (pairs.length === 0) pairs = [[0, 0]];
    if (pairs.length === 1) {
        pairs.push([wrap(pairs[0][0] + 0.5), wrap(pairs[0][1] + 0.5)]);
        pairs.sort(function (p, q) { return p[0] - q[0]; });
    }
    return pairs;
}

// Progress on the `to` side (1) for a progress on the `from` side (0), or back.
function mapProgress(pairs, value, from, to) {
    const count = pairs.length;
    for (let k = 0; k < count; k++) {
        const here = pairs[k];
        const next = pairs[(k + 1) % count];
        const span = wrap(next[from] - here[from]) || 1;
        const offset = wrap(value - here[from]);
        if (offset <= span) return wrap(here[to] + offset / span * (wrap(next[to] - here[to]) || 1));
    }
    return value;
}

function matchOutlines(a, b) {
    const pairs = pairCorners(a, b);
    const origin = pairs[0][0];
    const marks = [0];
    for (const start of a.starts) marks.push(wrap(start - origin));
    for (const start of b.starts) marks.push(wrap(mapProgress(pairs, start, 1, 0) - origin));
    marks.sort(function (p, q) { return p - q; });
    const cuts = [];
    for (const mark of marks)
        if (!cuts.length || mark - cuts[cuts.length - 1] > 1e-5) cuts.push(mark);
    if (1 - cuts[cuts.length - 1] < 1e-5) cuts.pop();
    const from = [];
    const to = [];
    const slice = function (shape, low, mid, high) {
        const index = cubicAt(shape, mid);
        const span = shape.spans[index];
        const t0 = Math.max(0, Math.min(1, nearest(low - shape.starts[index]) / span));
        const t1 = Math.max(0, Math.min(1, nearest(high - shape.starts[index]) / span));
        return cubicSlice(shape.cubics[index], t0, Math.max(t0, t1));
    };
    for (let k = 0; k < cuts.length; k++) {
        const low = cuts[k];
        const high = k + 1 < cuts.length ? cuts[k + 1] : 1;
        const mid = (low + high) / 2;
        const pieceA = slice(a, wrap(origin + low), wrap(origin + mid), wrap(origin + high));
        const pieceB = slice(b, mapProgress(pairs, wrap(origin + low), 0, 1),
            mapProgress(pairs, wrap(origin + mid), 0, 1), mapProgress(pairs, wrap(origin + high), 0, 1));
        for (let i = 0; i < 8; i++) {
            from.push(pieceA[i]);
            to.push(pieceB[i]);
        }
    }
    // Neighbouring pieces were cut independently; join them exactly so no frame shows a crack.
    for (const side of [from, to]) {
        const count = side.length / 8;
        for (let k = 0; k < count; k++) {
            const next = ((k + 1) % count) * 8;
            side[next] = side[k * 8 + 6];
            side[next + 1] = side[k * 8 + 7];
        }
    }
    return { from, to };
}

const cache = new Map();

// The matched form of two glyphs, ready to be mixed every frame. Glyphs are compared by
// identity, so keep them as constants (see shapes.mjs) and the match is computed once.
export function morph(fromGlyph, toGlyph) {
    if (!Array.isArray(fromGlyph) || !Array.isArray(toGlyph) || fromGlyph.length !== toGlyph.length || !fromGlyph.length)
        throw new TypeError("Two glyphs morph outline by outline, so they need the same number of outlines");
    let inner = cache.get(fromGlyph);
    if (!inner) {
        inner = new Map();
        cache.set(fromGlyph, inner);
    }
    let pair = inner.get(toGlyph);
    if (!pair) {
        pair = Object.freeze({
            from: fromGlyph,
            to: toGlyph,
            outlines: fromGlyph.map(function (outline, index) { return matchOutlines(outline, toGlyph[index]); }),
        });
        inner.set(toGlyph, pair);
    }
    return pair;
}

function round(value) {
    return Math.round(value * 100) / 100;
}

function pathOf(numbers, mix, other, scaleX, scaleY) {
    const at = function (index) {
        const value = other ? numbers[index] + (other[index] - numbers[index]) * mix : numbers[index];
        return round(value * (index % 2 ? scaleY : scaleX));
    };
    let path = "M" + at(0) + " " + at(1);
    for (let i = 0; i < numbers.length; i += 8)
        path += "C" + at(i + 2) + " " + at(i + 3) + " " + at(i + 4) + " " + at(i + 5) + " " + at(i + 6) + " " + at(i + 7);
    return path + "Z";
}

// SVG path data of a morph at `mix` (0 = from, 1 = to; values outside overshoot), with the
// glyph's unit box scaled to width × height.
export function morphPath(pair, mix, width = 1, height = width) {
    let path = "";
    for (const outline of pair.outlines) path += pathOf(outline.from, mix, outline.to, width, height);
    return path;
}

// SVG path data of a glyph at rest.
export function glyphPath(glyph, width = 1, height = width) {
    let path = "";
    for (const outline of glyph) {
        const numbers = [];
        for (const cubic of outline.cubics)
            for (let i = 0; i < 8; i++) numbers.push(cubic[i]);
        path += pathOf(numbers, 0, null, width, height);
    }
    return path;
}

// How far a marker's edges are from their rest size while it flows: the stretch is the gap
// the leading edge has opened over the trailing one, as a share of the marker's own size.
export function flowStretch(left, right, size) {
    return size > 0 ? (right - left) / size - 1 : 0;
}
