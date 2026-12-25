import QtQuick
import "../theme"

Item {
    id: root
    property string direction: "right"
    property bool engaged: false
    property bool shown: true
    property color color: Theme.tokens.textMuted
    property int pixelSize: Metrics.chevronIcon
    // Set where the chevron is centred inside a shape (a round well, a circular button).
    // Centring the ink box is not enough there: an open V reads as a triangle, whose weight
    // sits at its open end, so the box-centred glyph looks pushed away from its tip. Optical
    // centring moves it toward the tip by about a sixth of its depth, rounded to whole pixels
    // so the stroke renders exactly as sharp as before. Leave it off where the chevron lines
    // up with an edge instead, such as the trailing line of a settings row.
    property bool opticallyCentred: false
    readonly property real opticalShift: opticallyCentred ? Math.max(1, Math.round(pixelSize / 20)) : 0
    readonly property real restOpacity: 0.72
    readonly property var angles: ({ right: 0, down: 90, left: 180, up: 270 })
    implicitWidth: pixelSize
    implicitHeight: pixelSize
    rotation: angles[direction] !== undefined ? angles[direction] : 0
    opacity: !shown ? 0 : engaged ? 1 : restOpacity
    visible: opacity > 0
    Accessible.ignored: true
    Behavior on rotation {
        enabled: !Theme.tokens.reducedMotion
        NumberAnimation { duration: Motion.reveal; easing.type: Motion.easeStandard }
    }
    Behavior on opacity {
        enabled: !Theme.tokens.reducedMotion
        NumberAnimation { duration: Motion.reveal; easing.type: Motion.easeStandard }
    }
    PentadIcon {
        anchors.fill: parent
        // The 24-unit artwork spans x=9..16: centre its ink before the parent
        // rotates, so every direction and every animation frame share a centre.
        // The optical shift is applied along the same axis, so it always points at the tip.
        transform: Translate { x: -0.5 * root.pixelSize / 24 + root.opticalShift }
        source: Qt.resolvedUrl("../assets/icons/material/chevron-right-symbolic.svg")
        pixelSize: root.pixelSize
        color: root.color
        Accessible.ignored: true
    }
}
