import QtQuick
import QtQuick.Controls.Basic
import "../theme"
import "../logic/spring.mjs" as SpringLogic

// The knob stretches as it travels, then rounds up and bounces on arrival while the track fills
// with the accent. Two springs drive it (position and stretch), with the toggle-switch motion
// study's values; with reduced motion the knob jumps and nothing stretches.
// The empty track is a layer of the foreground over whatever is behind it, so it reads on a card,
// on a popover and on the bare surface alike; hover lays the usual state layer over it and a held
// knob widens a little towards the middle.
Switch {
    id: control
    property string accessibleName: text
    property string pendingDescription: "In progress"
    property string errorDescription: "Error"
    property bool pending: false
    property bool error: false
    property bool requestedEnabled: true
    enabled: requestedEnabled && !pending
    PentadButtonCursor {}
    implicitHeight: 36
    implicitWidth: Math.max(indicator.width, contentItem.implicitWidth)
    padding: 0
    spacing: Metrics.space3
    Accessible.name: accessibleName
    Accessible.role: Accessible.CheckBox
    Accessible.checked: checked
    Accessible.description: pending ? pendingDescription : error ? errorDescription : ""

    // 0 = off, 1 = on, overshooting on landing. While a finger drags the knob it follows
    // visualPosition and the spring takes over from there on release.
    readonly property real travel: Math.min(1, Math.max(0, positionSpring.value))
    readonly property real stretch: Math.min(1, Math.max(0, stretchSpring.value)) * 8
    property bool springReady: false
    property real hoverLayer: hovered && enabled ? Metrics.stateHover : 0
    Behavior on hoverLayer {
        enabled: !Theme.tokens.reducedMotion
        NumberAnimation {
            duration: Motion.short
            easing.type: Motion.easeStandard
        }
    }
    property real pressGrow: down && !Theme.tokens.reducedMotion ? 3 : 0
    Behavior on pressGrow {
        enabled: !Theme.tokens.reducedMotion
        NumberAnimation {
            duration: Motion.press
            easing.type: Motion.easeStandard
        }
    }
    Component.onCompleted: {
        positionSpring.target = checked ? 1 : 0;
        positionSpring.snap();
        springReady = true;
    }
    onCheckedChanged: {
        if (!springReady) return;
        positionSpring.target = checked ? 1 : 0;
        stretchSpring.target = 0;
        stretchSpring.push(SpringLogic.toggleStretchKick);
    }
    onVisualPositionChanged: if (down && springReady) positionSpring.jump(mirrored ? 1 - visualPosition : visualPosition)
    PentadSpring {
        id: positionSpring
        stiffness: SpringLogic.toggleSprings.position[0]
        damping: SpringLogic.toggleSprings.position[1]
    }
    PentadSpring {
        id: stretchSpring
        stiffness: SpringLogic.toggleSprings.stretch[0]
        damping: SpringLogic.toggleSprings.stretch[1]
    }
    PentadFrameClock {
        running: control.visible && !(positionSpring.settled && stretchSpring.settled)
        onTriggered: {
            positionSpring.advance(frameTime);
            stretchSpring.advance(frameTime);
        }
    }

    indicator: Rectangle {
        id: track
        x: control.mirrored ? control.width - width : 0
        y: (control.height - height) / 2
        width: 44
        height: 26
        radius: height / 2
        color: control.error ? Qt.alpha(Theme.tokens.error, 0.15)
            : Qt.tint(Qt.tint(Theme.tokens.layerTrack, Qt.alpha(Theme.tokens.accent, control.travel)),
                Qt.alpha(Theme.tokens.text, control.hoverLayer))
        // Borderless at rest; only the error state draws a softened status edge.
        border.width: control.error ? 1 : 0
        border.color: Qt.alpha(Theme.tokens.error, 0.7)
        opacity: control.enabled || control.pending ? 1 : Metrics.stateDisabled
        Rectangle {
            id: thumb
            // The edge in front leads: when switching on, the knob's left edge is pulled back
            // by the stretch while the right edge runs ahead (and the mirror when switching off).
            // A held knob grows towards the middle of the track, so the edge at the track's end stays put.
            readonly property real logicalX: 3 + positionSpring.value * (track.width - 26)
                - (control.checked ? control.stretch * control.travel : 0) - control.pressGrow * control.travel
            x: control.mirrored ? track.width - logicalX - width : logicalX
            y: (track.height - height) / 2
            width: 20 + control.stretch + control.pressGrow
            height: 20
            radius: height / 2
            color: Qt.tint(Theme.tokens.textMuted, Qt.alpha(Theme.tokens.onAccent, control.travel))
            PentadLoadingIndicator {
                anchors.centerIn: parent
                width: 14
                height: 14
                running: control.pending
                visible: running
                color: control.checked ? Theme.tokens.accent : Theme.tokens.surface
            }
        }
        Rectangle {
            anchors.fill: parent
            anchors.margins: -3
            radius: height / 2
            color: "transparent"
            border.width: control.visualFocus ? Metrics.focusRing : 0
            border.color: Theme.tokens.accent
        }
    }
    contentItem: Text {
        textFormat: Text.PlainText
        leftPadding: control.text && !control.mirrored ? control.indicator.width + control.spacing : 0
        rightPadding: control.text && control.mirrored ? control.indicator.width + control.spacing : 0
        text: control.text
        color: control.enabled ? Theme.tokens.text : Theme.tokens.textFaint
        font.family: Theme.tokens.fontFamily; font.pixelSize: Metrics.textBody
        verticalAlignment: Text.AlignVCenter
    }
}
