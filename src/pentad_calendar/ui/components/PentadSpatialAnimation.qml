import QtQuick
import "../theme"

// Moves a position or a size on an expressive spatial curve (Motion.curve*Spatial).
// speed: "fast" for markers, handles and small elements (settles with a small overshoot),
// "default" for panels and surfaces, "slow" for large full-screen moves.
// With reduced motion the duration is 0, so the change lands at once.
NumberAnimation {
    property string speed: "default"
    duration: speed === "fast" ? Motion.fastSpatial : speed === "slow" ? Motion.slowSpatial : Motion.defaultSpatial
    easing.type: Easing.BezierSpline
    easing.bezierCurve: speed === "fast" ? Motion.curveFastSpatial
        : speed === "slow" ? Motion.curveSlowSpatial : Motion.curveDefaultSpatial
}
