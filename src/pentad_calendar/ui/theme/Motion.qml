pragma Singleton
import QtQuick
import QtQml
import "../logic/motion.mjs" as MotionLogic

QtObject {
    readonly property int shortDuration: 160
    readonly property int mediumDuration: 240
    readonly property int longDuration: 320
    readonly property int standardDuration: 260
    readonly property int pressDuration: 60
    readonly property int stateDuration: 140
    readonly property int revealDuration: 200
    // A fill or a marker gliding to a new value along a bar (the scrubber); 150 ms with the ease-out-expo-like
    // curve of the motion study it was drawn from.
    readonly property int glideDuration: 150
    // Named curves: use these instead of an Easing literal.
    readonly property int easeStandard: Easing.OutCubic
    readonly property int easeEnter: Easing.OutCubic
    readonly property int easeExit: Easing.InCubic
    // Springs for SpringAnimation { spring; damping }. Snappy is for presses, handles and toggles;
    // soft is for surfaces and fills settling. A spring has no duration, so its Behavior or
    // animation must be disabled while reducedMotion is true.
    readonly property real springSnappy: 6.0
    readonly property real springSnappyDamping: 0.6
    readonly property real springSoft: 3.5
    readonly property real springSoftDamping: 0.55
    // Expressive motion (logic/motion.mjs). Spatial moves things, position and size: it starts quickly
    // and the fast speed settles with a small overshoot, so markers and handles feel thrown. Effects
    // change colour and opacity and never overshoot. Use them through PentadSpatialAnimation and
    // PentadEffectsAnimation, which also honour reduced motion; a surface that is flush with a screen
    // edge or the bar clamps its progress at 1 so the overshoot never opens a gap.
    readonly property var curveFastSpatial: Array.from(MotionLogic.expressive.fastSpatial.curve)
    readonly property var curveDefaultSpatial: Array.from(MotionLogic.expressive.defaultSpatial.curve)
    readonly property var curveSlowSpatial: Array.from(MotionLogic.expressive.slowSpatial.curve)
    readonly property var curveFastEffects: Array.from(MotionLogic.expressive.fastEffects.curve)
    readonly property var curveDefaultEffects: Array.from(MotionLogic.expressive.defaultEffects.curve)
    readonly property var curveSlowEffects: Array.from(MotionLogic.expressive.slowEffects.curve)
    readonly property int fastSpatial: reducedMotion ? reducedDuration : MotionLogic.expressive.fastSpatial.duration
    readonly property int defaultSpatial: reducedMotion ? reducedDuration : MotionLogic.expressive.defaultSpatial.duration
    readonly property int slowSpatial: reducedMotion ? reducedDuration : MotionLogic.expressive.slowSpatial.duration
    readonly property int fastEffects: reducedMotion ? reducedDuration : MotionLogic.expressive.fastEffects.duration
    readonly property int defaultEffects: reducedMotion ? reducedDuration : MotionLogic.expressive.defaultEffects.duration
    readonly property int slowEffects: reducedMotion ? reducedDuration : MotionLogic.expressive.slowEffects.duration
    readonly property bool reducedMotion: Theme.tokens.reducedMotion
    readonly property int reducedDuration: 0
    readonly property int short: Theme.tokens.reducedMotion ? reducedDuration : shortDuration
    readonly property int medium: Theme.tokens.reducedMotion ? reducedDuration : mediumDuration
    readonly property int long: Theme.tokens.reducedMotion ? reducedDuration : longDuration
    readonly property int standard: reducedMotion ? reducedDuration : standardDuration
    readonly property int press: reducedMotion ? reducedDuration : pressDuration
    readonly property int state: reducedMotion ? reducedDuration : stateDuration
    readonly property int reveal: reducedMotion ? reducedDuration : revealDuration
}
