// The time a frame-driven animation advances by, when it is stepped once for every frame its window
// shows (components/PentadFrameClock.qml) instead of by Qt's animation timer. That timer ticks at the
// refresh rate of the first screen Qt learned about, or every 16 ms with several windows open, so on
// a faster screen everything moved at about 60 steps a second.
//
// A frame's step is the screen's own interval, not the wall clock's reading between two frames: the
// clock counts whole milliseconds, and at 3 ms a frame its jitter would show as shaking. The wall
// clock only steers: the step leans a little toward what the clock says is owed, a long gap (frames
// that were not shown) is paid at once, and a frame that comes early while the motion is ahead is
// skipped.

export const maxStep = 0.05;      // seconds; a longer gap is a pause, not motion to catch up
export const lean = 0.15;         // the share of the owed time a frame pays on top of its interval

// `interval`: the screen's frame interval in seconds (measured, `nextPace`). `owed`: wall-clock seconds since the clock
// started, less the seconds already stepped. Returns the seconds to step now (0 skips the frame).
export function frameStep(interval, owed) {
    const frame = Number(interval) > 0 ? Number(interval) : 1 / 60;
    const due = Number.isFinite(Number(owed)) ? Number(owed) : 0;
    if (due > 3 * frame) return Math.min(maxStep, due);
    if (due < -0.6 * frame) return 0;
    return Math.max(0, Math.min(maxStep, frame + lean * due));
}

// The frame interval is measured, since Qt Quick names no refresh rate for a window's screen: `pace`
// is {interval, frames, odd}, and `nextPace` takes the wall-clock seconds between two shown frames.
// The first frames are averaged plainly, later ones weigh a tenth, so whole-millisecond readings
// settle on the true interval. A gap far from it is a hitch and is left out; three such in a row are
// a new rate (another screen, a changed mode), and the measuring starts again from there.
export const startPace = Object.freeze({ interval: 0, frames: 0, odd: 0 });
export function nextPace(pace, gap) {
    const seconds = Number(gap);
    if (!(seconds > 0.0009) || seconds > 0.1) return pace;
    if (!(pace.interval > 0)) return { interval: seconds, frames: 1, odd: 0 };
    if (seconds > 1.8 * pace.interval + 0.001 || seconds < pace.interval / 1.8 - 0.001)
        return pace.odd >= 2 ? { interval: seconds, frames: 1, odd: 0 } : { interval: pace.interval, frames: pace.frames, odd: pace.odd + 1 };
    const weight = Math.max(0.1, 1 / (pace.frames + 1));
    return { interval: pace.interval + (seconds - pace.interval) * weight, frames: pace.frames + 1, odd: 0 };
}
// The step for a frame at that pace. Until four frames are measured the wall clock is all there is,
// so the frame pays what is owed.
export function paceStep(pace, owed) {
    const due = Number.isFinite(Number(owed)) ? Number(owed) : 0;
    if (!(pace.frames >= 4)) return Math.max(0, Math.min(maxStep, due));
    return frameStep(pace.interval, due);
}
