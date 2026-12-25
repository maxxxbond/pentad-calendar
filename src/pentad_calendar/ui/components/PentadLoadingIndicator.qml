pragma ComponentBehavior: Bound
import QtQuick
import "../theme"
import "../logic/shapes.mjs" as Shapes

// Pentad's busy indicator: one shape that keeps flowing into the next (the set Material 3
// Expressive's loading indicator cycles through) while it turns, in place of Qt's BusyIndicator.
// For a wait whose progress is unknown; a known share belongs on a progress ring or bar.
//
// It does work only while it runs and shows. With reduced motion the shape holds still and only
// breathes in opacity, so a wait still reads as alive without anything moving.
Item {
    id: root
    property bool running: true
    property color color: Theme.tokens.accent
    // Milliseconds each shape holds before it flows into the next.
    property int step: 650

    readonly property bool active: running && visible && width > 0
    readonly property bool reduced: Theme.tokens.reducedMotion
    // Steps taken since it started; the shape is this modulo the set, the extra turn grows with it.
    property int turns: 0

    implicitWidth: 24
    implicitHeight: 24
    // Callers name the wait ("Thinking…", "Reading files").
    Accessible.role: Accessible.ProgressBar

    onActiveChanged: if (!active) turns = 0

    Timer {
        interval: root.step
        repeat: true
        running: root.active && !root.reduced
        onTriggered: root.turns += 1
    }

    Item {
        id: spinner
        anchors.centerIn: parent
        width: Math.min(root.width, root.height)
        height: width

        // A slow steady turn; each new shape also lands a little further round, so the turn
        // seems to lunge with every morph.
        RotationAnimator on rotation {
            from: 0
            to: 360
            duration: root.step * 7
            loops: Animation.Infinite
            running: root.active && !root.reduced
        }

        PentadMorph {
            id: morph
            anchors.fill: parent
            color: root.color
            glyph: Shapes.loading[root.reduced ? 0 : root.turns % Shapes.loading.length]
            rotation: root.reduced ? 0 : root.turns * 90
            Behavior on rotation {
                enabled: !root.reduced && root.turns > 0
                PentadSpatialAnimation {
                    speed: "fast"
                }
            }
        }
    }

    // The breath is a change of opacity, not of place, so it keeps the unreduced duration: with
    // reduced motion nothing moves, but a wait must not look frozen either.
    SequentialAnimation on opacity {
        running: root.active && root.reduced
        loops: Animation.Infinite
        onRunningChanged: if (!running) root.opacity = 1
        NumberAnimation {
            to: 0.45
            duration: Motion.longDuration * 2
            easing.type: Easing.InOutSine
        }
        NumberAnimation {
            to: 1
            duration: Motion.longDuration * 2
            easing.type: Easing.InOutSine
        }
    }
}
