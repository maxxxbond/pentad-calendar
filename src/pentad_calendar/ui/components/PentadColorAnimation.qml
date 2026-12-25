import QtQuick
import "../theme"

// Changes a colour on an expressive effects curve, which never overshoots.
// speed: "fast", "default" or "slow". With reduced motion the duration is 0.
ColorAnimation {
    property string speed: "default"
    duration: speed === "fast" ? Motion.fastEffects : speed === "slow" ? Motion.slowEffects : Motion.defaultEffects
    easing.type: Easing.BezierSpline
    easing.bezierCurve: speed === "fast" ? Motion.curveFastEffects
        : speed === "slow" ? Motion.curveSlowEffects : Motion.curveDefaultEffects
}
