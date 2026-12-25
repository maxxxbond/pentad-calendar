pragma ComponentBehavior: Bound
import QtQuick
import "../theme"
import "../logic/action-feedback.mjs" as Feedback

// Replaces an action's existing glyph; never participates in input or the surrounding layout.
// A receipt belongs to the owner. Ending a request is not, on its own, evidence of success.
Loader {
    id: face
    property string phase: "idle"
    property real measuredProgress: -1
    property real rasterScale: 1
    readonly property color tone: Theme.tokens[Feedback.inkRole(phase)]
    property color ink: tone
    readonly property color wash: Qt.alpha(tone, 0.12)
    property Component ring: Component {
        PentadProgressRing {
            color: face.ink
            progress: face.measuredProgress
            running: visible && !Theme.tokens.reducedMotion
            Accessible.ignored: true
        }
    }
    visible: phase !== "idle"
    active: visible
    Accessible.ignored: true
    sourceComponent: phase === "pending" ? ring : mark
    Component {
        id: mark
        PentadIcon {
            source: Qt.resolvedUrl("../assets/icons/material/screenshot/" + (face.phase === "error" ? "error" : "check") + "-symbolic.svg")
            pixelSize: Math.min(face.width, face.height)
            rasterScale: face.rasterScale
            color: face.ink
            Accessible.ignored: true
        }
    }
}
