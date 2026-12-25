// Damped springs described as "stiffness damping", stepped with the same semi-implicit Euler
// integration (four substeps, frame time capped at 1/30 s) as the motion studies the file drop
// was drawn from, so a spring with the same two numbers moves the same way here.

export const maxFrame = 1 / 30;
export const substeps = 4;

// The file drop's springs, as [stiffness, damping], copied from its source.
export const fileDropSprings = Object.freeze({
    zone: [380, 16],      // the zone squashing on a press or a drop
    hover: [300, 26],     // the zone lifting while something is dragged over it
    circle: [420, 14],    // the circle gulping the drop and settling when done
    arrow: [420, 30],     // the arrow leaving when work starts
    percent: [420, 30],   // the percentage appearing
    ring: [300, 30],      // the progress ring appearing
    flood: [260, 21],     // the success colour filling the circle
    check: [200, 26],     // the check drawing itself
    line: [360, 30],      // a text line rolling to its new text
});

// The motion studies' shared presets from their tokens.css, for movements that have no spring of
// their own.
export const sharedSprings = Object.freeze({
    follow: [900, 50],    // held by the pointer: no overshoot, no lag
    settle: [280, 22],    // landing on a value: one small overshoot
    soft: [260, 24],      // large moves: panels, sheets, a target gliding along the bar
    pop: [520, 16],       // an icon or number popping on select
    fade: [420, 32],      // opacity and small slides
});

// A spring described the way motion libraries do, by the time it takes to settle and how much it
// overshoots (0 = none), as [stiffness, damping] for unit mass: k = (2π/duration)², c = 4π(1 − bounce)/duration.
export function springFromDuration(duration, bounce) {
    const d = Number(duration);
    const b = Number(bounce);
    if (!(d > 0) || !Number.isFinite(b) || b < 0 || b >= 1)
        throw new TypeError("A duration spring needs a duration above 0 and a bounce from 0 up to, not including, 1");
    return [Math.pow(2 * Math.PI / d, 2), 4 * Math.PI * (1 - b) / d];
}

// The scrubber's thumb: it settles in a quarter second with a hint of bounce.
export const scrubberSprings = Object.freeze({
    thumb: springFromDuration(0.25, 0.1),
});

// The toggle switch's springs, as [stiffness, damping], copied from its source. The knob's
// position lands with a small bounce; the stretch spring is kicked with `toggleStretchKick`
// (a velocity) on every flip so the knob grows long towards where it is going.
export const toggleSprings = Object.freeze({
    position: [320, 18],
    stretch: [300, 20],
});
export const toggleStretchKick = 60;

// The hold button's springs, as [stiffness, damping], from the motion study's tokens.css.
export const holdSprings = Object.freeze({
    release: [260, 14],   // the fill springing back to empty when the press lets go early
    morph: [320, 20],     // the pill squashing under the press and popping when the hold lands
});

export function parseSpring(text) {
    const parts = String(text).trim().split(/\s+/).map(Number);
    if (parts.length !== 2 || !parts.every(n => Number.isFinite(n) && n >= 0))
        throw new TypeError("A spring is two non-negative numbers: stiffness damping");
    return parts;
}

// Advances {value, velocity} towards target over dt seconds and returns the new pair.
export function stepSpring(value, velocity, target, stiffness, damping, dt) {
    const frame = Math.min(Math.max(0, Number(dt) || 0), maxFrame);
    const h = frame / substeps;
    let x = value;
    let v = velocity;
    for (let i = 0; i < substeps; i++) {
        const a = -stiffness * (x - target) - damping * v;
        v += a * h;
        x += v * h;
    }
    return { value: x, velocity: v };
}

// Advances {value, velocity} towards target over dt seconds by the spring's exact solution, for a
// target that stays put during the step. Unlike stepSpring it does not depend on how the time is cut
// into frames: 60 Hz, 144 Hz and an uneven frame all land on the same path. Use it for motion that
// must look the same on every display; stepSpring stays for the springs copied from motion studies.
export function stepSpringExact(value, velocity, target, stiffness, damping, dt) {
    const t = Math.min(Math.max(0, Number(dt) || 0), maxFrame);
    if (!(t > 0) || !(stiffness > 0)) return { value, velocity };
    const x0 = value - target;
    const w = Math.sqrt(stiffness);
    const ratio = damping / (2 * w);
    const decay = ratio * w;
    if (ratio < 1 - 1e-6) {
        const wd = w * Math.sqrt(1 - ratio * ratio);
        const e = Math.exp(-decay * t);
        const b = (velocity + decay * x0) / wd;
        const cos = Math.cos(wd * t);
        const sin = Math.sin(wd * t);
        return {
            value: target + e * (x0 * cos + b * sin),
            velocity: e * ((b * wd - decay * x0) * cos - (x0 * wd + decay * b) * sin),
        };
    }
    if (ratio <= 1 + 1e-6) {
        const e = Math.exp(-w * t);
        const b = velocity + w * x0;
        return { value: target + e * (x0 + b * t), velocity: e * (b - w * (x0 + b * t)) };
    }
    const s = w * Math.sqrt(ratio * ratio - 1);
    const r1 = -decay + s;
    const r2 = -decay - s;
    const c1 = (velocity - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    return { value: target + c1 * e1 + c2 * e2, velocity: c1 * r1 * e1 + c2 * r2 * e2 };
}

export function springSettled(value, velocity, target, epsilon = 0.0005) {
    return Math.abs(value - target) < epsilon && Math.abs(velocity) < epsilon * 10;
}

// Shown progress for real progress: the ring follows it as-is. For a demo or a step with no
// measurable progress, uploadPace maps elapsed/duration to a quick start, a stall around the
// middle and a run home, like the source.
export function uploadPace(x) {
    const t = Math.max(0, Math.min(1, Number(x) || 0));
    const p = t < 0.35 ? t * 1.4 : t < 0.6 ? 0.49 + (t - 0.35) * 0.4 : 0.59 + (t - 0.6) * 1.025;
    return Math.max(0, Math.min(1, p));
}

// The drawn part of the check mark (a polyline on a 24 grid) for a draw fraction 0..1.
export const checkPoints = Object.freeze([[5, 12.5], [9.5, 17], [19, 7.5]]);

export function partialPolyline(points, fraction) {
    const f = Math.max(0, Math.min(1, Number(fraction) || 0));
    if (f >= 1) return points.slice();
    const lengths = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        const l = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
        lengths.push(l);
        total += l;
    }
    let left = total * f;
    const out = [points[0]];
    for (let i = 1; i < points.length; i++) {
        const l = lengths[i - 1];
        if (left >= l) {
            out.push(points[i]);
            left -= l;
            continue;
        }
        if (left > 0) {
            const k = left / l;
            out.push([points[i - 1][0] + (points[i][0] - points[i - 1][0]) * k,
                points[i - 1][1] + (points[i][1] - points[i - 1][1]) * k]);
        }
        break;
    }
    return out;
}

// The spring dropdown's springs, as [stiffness, damping], copied from its source.
export const dropdownSprings = Object.freeze({
    menu: [300, 23],           // the menu's height dropping out under the trigger
    lift: [260, 24],           // the pair lifting by half the menu so it stays centred
    chevron: [300, 18],        // the chevron turning over
    fade: [400, 34],           // the menu's opacity
    press: [500, 18],          // the trigger squashing on a press or a pick
    roll: [340, 26],           // the picked value rolling up into the trigger
    row: [300, 24],            // each row falling into place
    check: [260, 26],          // the check drawing itself
    highlightLead: [620, 36],  // the highlight's edge facing the move
    highlightTrail: [200, 20], // the edge that lags, which makes the stretch
    highlightFade: [400, 32],  // the highlight appearing
});

// Seconds, and the trigger's squash, from the same source.
export const dropdownTiming = Object.freeze({
    openDelay: 0.05,      // the first row waits this long after the menu starts to drop
    stagger: 0.045,       // between rows falling in, top first
    closeStagger: 0.02,   // between rows leaving, bottom first
    closeAfterPick: 0.24, // the check draws before the menu folds away
    pressOpen: 0.965,
    pressPick: 0.955,
});

// When row `index` of `count` starts to move for an open (true) or a close (false).
export function dropdownRowDelay(index, count, opening) {
    return opening
        ? dropdownTiming.openDelay + index * dropdownTiming.stagger
        : (count - 1 - index) * dropdownTiming.closeStagger;
}

// The highlight between its two edge springs, kept inside the menu's padding and never thinner
// than `minimum`, as {top, height}.
export function highlightSpan(topEdge, bottomEdge, padding, menuHeight, minimum = 16) {
    const top = Math.max(padding, Math.min(menuHeight - padding - minimum, Math.min(topEdge, bottomEdge - minimum)));
    const bottom = Math.max(top + minimum, Math.min(menuHeight - padding, bottomEdge));
    return { top, height: bottom - top };
}

// The menu narrows a little while it is short and widens a touch past full on the overshoot.
export function menuWidthScale(height, fullHeight) {
    const t = fullHeight > 0 ? Math.max(0, Math.min(1.06, height / fullHeight)) : 0;
    return 0.9 + 0.1 * t;
}

// Seconds until the menu's height spring, folding from `height` (moving at `velocity`) to 0, first
// drops under one pixel, stepped at `dt` like a frame loop. The list stays on screen this long.
export function dropdownFoldSeconds(height, velocity = 0, dt = 1 / 60, limit = 2) {
    const [k, c] = dropdownSprings.menu;
    let state = { value: Math.max(0, Number(height) || 0), velocity: Number(velocity) || 0 };
    let t = 0;
    while (state.value >= 1 && t < limit) {
        state = stepSpring(state.value, state.velocity, 0, k, c, dt);
        t += dt;
    }
    return t;
}
