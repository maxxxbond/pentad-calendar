// The shapes Pentad morphs between, as glyphs for shape-morph.mjs: lists of outlines in a unit
// box (0..1 on both axes, y down). They are constants on purpose: a morph is matched once per
// pair of glyphs and found again by identity.
import { circle, roundedPolygon, roundedRect } from "./shape-morph.mjs";

function scaled(points, grid) {
    return points.map(function (p) { return [p[0] / grid, p[1] / grid]; });
}

// Play and pause on the 960 grid of the media icons they stand in for, so they sit where the
// other transport icons sit. The triangle is cut down the middle (the halves overlap by a hair
// so no seam shows) and each half becomes one bar; its tip is two corners, so the right bar's
// two outer corners both grow out of it.
const grid = 960;
const tip = 40 / grid;
const bar = 72 / grid;

export const play = Object.freeze([
    roundedPolygon(scaled([[336, 213], [484, 309.1], [484, 650.9], [336, 747]], grid), [tip, 0, 0, tip]),
    roundedPolygon(scaled([[480, 306.5], [713.6, 458.3], [713.6, 501.7], [480, 653.5]], grid), [0, tip, tip, 0]),
]);

export const pause = Object.freeze([
    roundedRect(228 / grid, 228 / grid, 168 / grid, 504 / grid, bar),
    roundedRect(564 / grid, 228 / grid, 168 / grid, 504 / grid, bar),
]);

// A dot: the shape something has before it becomes anything else.
export const dot = Object.freeze([circle(0.5, 0.5, 0.3)]);

// The loading indicator's shapes, after the set Material 3 Expressive's loading indicator cycles
// through: a soft burst, a nine-sided cookie, a pentagon, a pill, a sunny star, a four-sided
// cookie and an oval. Each is one outline in the unit box, a little inside it so the overshoot of
// a morph never reaches the edge. Order matters: neighbours differ enough to read as a change.
const centre = 0.5;
const reach = 0.46;

// Corners on a circle of `radius` around the centre, clockwise on screen from `turn` degrees
// (0 points up); `inner` > 0 alternates every other corner onto a circle that much smaller.
function ring(count, radius, inner = 1, turn = 0, squash = 1) {
    const points = [];
    for (let k = 0; k < count; k++) {
        const angle = (turn + 360 * k / count) * Math.PI / 180;
        const r = radius * (k % 2 === 1 ? inner : 1);
        points.push([centre + r * Math.sin(angle), centre - r * squash * Math.cos(angle)]);
    }
    return points;
}

function star(points, inner, outerRound, innerRound) {
    const corners = ring(points * 2, reach, inner);
    return roundedPolygon(corners, corners.map(function (_, k) { return k % 2 === 1 ? innerRound : outerRound; }));
}

// A pill lying on the diagonal: a long capsule turned 45 degrees.
function pill() {
    const half = reach * 0.98;
    const thick = 0.22;
    const d = Math.SQRT1_2;
    const ends = [[centre - half * d, centre + half * d], [centre + half * d, centre - half * d]];
    const nx = thick * d;
    const ny = thick * d;
    return roundedPolygon([
        [ends[0][0] - nx, ends[0][1] - ny], [ends[1][0] - nx, ends[1][1] - ny],
        [ends[1][0] + nx, ends[1][1] + ny], [ends[0][0] + nx, ends[0][1] + ny],
    ], thick);
}

// An oval tilted the other way: corners on an ellipse, rounded until no corner is left.
function oval() {
    const corners = ring(8, reach, 1, 0, 0.74).map(function (p) {
        const x = p[0] - centre;
        const y = p[1] - centre;
        return [centre + (x - y) * Math.SQRT1_2, centre + (x + y) * Math.SQRT1_2];
    });
    return roundedPolygon(corners, 0.5);
}

export const loading = Object.freeze([
    Object.freeze([star(10, 0.8, 0.07, 0.07)]),
    Object.freeze([star(9, 0.84, 0.1, 0.1)]),
    Object.freeze([roundedPolygon(ring(5, reach), 0.09)]),
    Object.freeze([pill()]),
    Object.freeze([star(8, 0.86, 0.04, 0.04)]),
    Object.freeze([star(4, 0.72, 0.16, 0.16)]),
    Object.freeze([oval()]),
]);
