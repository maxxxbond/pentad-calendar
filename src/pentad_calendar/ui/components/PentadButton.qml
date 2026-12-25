pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Controls.Basic
import "../theme"
import "../logic/action-feedback.mjs" as Feedback

Button {
    id: control
    property string accessibleName: text
    property bool pending: false
    property bool error: false
    // Set on commands that report their own progress/outcome, not on toggles or navigation.
    property bool actionFeedback: false
    property bool confirmed: false
    readonly property string actionPhase: Feedback.actionPhase(pending, actionFeedback && error, actionFeedback && confirmed)
    readonly property bool stableSlot: actionFeedback && !glyph
    // Operation feedback is supplied by the owner; pressed/checked remain Qt input states.
    property string feedbackDescription: ""
    // A real 0..1 measurement is optional; unknown length uses the indeterminate ring.
    property real pendingProgress: -1
    property bool keepPendingLabel: false
    readonly property bool pendingWithLabel: pending && (keepPendingLabel || actionFeedback) && !glyph
    readonly property real iconGap: iconSize + Metrics.space1
    readonly property Component pendingIndicator: Component {
        PentadProgressRing {
            color: control.pendingInk
            progress: control.pendingProgress
            running: visible && (!control.actionFeedback || !Theme.tokens.reducedMotion)
            Accessible.ignored: true
        }
    }
    property color pendingInk: actionFeedback ? (primary || accentFilled ? Theme.tokens.onAccent : Theme.tokens.accent) : Theme.tokens.textMuted
    property bool requestedEnabled: true
    property int controlHeight: Metrics.controlMedium
    property url iconSource: ""
    property int iconSize: Metrics.statusIcon
    // PentadIcon.rasterScale for the button's icons, inside a surface zoomed as a whole.
    property real iconRasterScale: 1
    property string chevron: ""
    // Where the button stands among its neighbours. One surface (a card, a sheet, a tray) has at
    // most one "primary": the action that commits or finishes. "secondary" (the default) is every
    // other action, "quiet" a text link with no fill for an optional or backing-out action (Cancel,
    // Defaults, Remove in a list), "danger" an action that throws something away.
    property string variant: "secondary"
    // An icon before the label (iconSource alone makes a round icon button with no label).
    property url leadingIcon: ""
    readonly property bool primary: variant === "primary"
    readonly property bool quiet: variant === "quiet"
    readonly property bool danger: variant === "danger"
    // Resting fill; a button on a raised card passes the next elevation step so it stays visible.
    property color restFill: Theme.tokens.surfaceRaised
    // A primary that cannot be pressed yet falls back to the secondary look, so a dim accent never
    // reads as a live action.
    readonly property bool lit: enabled || pending
    readonly property color variantFill: primary && lit ? Theme.tokens.accent
        : quiet ? "transparent"
        : danger ? Qt.tint(restFill, Qt.alpha(Theme.tokens.error, 0.14))
        : restFill
    readonly property color variantInk: primary && lit ? Theme.tokens.onAccent
        : quiet ? Theme.tokens.accent
        : danger ? Theme.tokens.error
        : Theme.tokens.text
    // Ink for the label, icon and chevron; a button that sits on an accent fill passes `onAccent`.
    property color ink: variantInk
    readonly property bool customFill: restFill !== Theme.tokens.surfaceRaised
    // A choice among chips (one action, one format): checked fills with the accent, so the pick
    // reads as chosen at a glance rather than as one more resting chip.
    property bool filledChecked: false
    readonly property bool accentFilled: filledChecked && checked && enabled
    readonly property bool glyph: iconSource.toString() !== "" || chevron !== ""
    readonly property bool hasLeading: leadingIcon.toString() !== "" && !glyph
    enabled: requestedEnabled && !pending
    PentadButtonCursor {}
    implicitHeight: controlHeight
    implicitWidth: Math.max(controlHeight, contentItem.implicitWidth + (quiet ? 2 * Metrics.space2 : 24))
    Accessible.name: accessibleName
    Accessible.role: Accessible.Button
    Accessible.description: feedbackDescription || (pending ? "In progress" : error ? "Error" : actionPhase === "success" ? "Done" : "")
    contentItem: Item {
        // Centre icon + label as one unit even when the owner stretches this button into a row.
        readonly property real slotX: control.stableSlot ? Math.max(0, (width - implicitWidth) / 2) : 0
        implicitWidth: control.glyph ? control.iconSize : label.implicitWidth + (control.stableSlot || control.pendingWithLabel ? control.iconGap : control.hasLeading ? leading.width + Metrics.space1 : 0)
        implicitHeight: control.glyph ? control.iconSize : label.implicitHeight
        PentadIcon {
            id: leading
            visible: control.hasLeading && control.actionPhase === "idle"
            x: parent.slotX
            anchors.verticalCenter: parent.verticalCenter
            source: control.leadingIcon
            pixelSize: control.stableSlot ? control.iconSize : Metrics.statusIcon
            rasterScale: control.iconRasterScale
            color: label.color
            Accessible.ignored: true
        }
        Text {
            id: label
            anchors.fill: parent
            anchors.leftMargin: control.stableSlot || control.pendingWithLabel ? control.iconGap : leading.visible ? leading.width + Metrics.space1 : 0
            visible: !control.glyph && (!control.pending || control.pendingWithLabel)
            text: control.text
            textFormat: Text.PlainText
            color: control.enabled ? (control.accentFilled ? Theme.tokens.onAccent : control.checked ? Theme.tokens.accent : control.ink) : control.pending ? Theme.tokens.textMuted : Theme.tokens.textFaint
            font.family: Theme.tokens.fontFamily
            font.pixelSize: Metrics.textBody
            font.weight: control.primary || control.quiet ? Font.Medium : Font.Normal
            horizontalAlignment: Text.AlignHCenter
            verticalAlignment: Text.AlignVCenter
            elide: Text.ElideRight
        }
        PentadIcon {
            anchors.centerIn: parent
            visible: control.actionPhase === "idle" && control.iconSource.toString() !== ""
            source: control.iconSource
            pixelSize: control.iconSize
            rasterScale: control.iconRasterScale
            color: control.enabled ? (control.accentFilled ? Theme.tokens.onAccent : control.checked ? Theme.tokens.accent : control.ink) : control.pending ? Theme.tokens.textMuted : Theme.tokens.textFaint
            Accessible.ignored: true
        }
        PentadActionFeedback {
            id: receipt
            objectName: "pentad-button-progress"
            x: control.stableSlot ? parent.slotX : control.pendingWithLabel ? 0 : (parent.width - width) / 2
            anchors.verticalCenter: parent.verticalCenter
            width: control.iconSize
            height: width
            phase: control.actionPhase
            ring: control.pendingIndicator
            ink: control.primary || control.accentFilled ? Theme.tokens.onAccent : tone
            rasterScale: control.iconRasterScale
        }
        PentadChevron {
            anchors.centerIn: parent
            visible: control.actionPhase === "idle" && control.chevron !== ""
            direction: control.chevron === "" ? "right" : control.chevron
            opticallyCentred: true
            engaged: control.hovered || control.activeFocus || control.down
            pixelSize: control.iconSize
            color: control.enabled ? control.ink : control.pending ? Theme.tokens.textMuted : Theme.tokens.textFaint
        }
    }
    // A true capsule at every height (a square icon button becomes a circle): continuous corners
    // at half the height read as a rounded rectangle. Checked is one elevation step; hover and
    // press are state layers of the ink over that fill. An error keeps the fill and adds a
    // softened outline with a faint tint; otherwise the only edge is the keyboard focus ring.
    background: Rectangle {
        readonly property color baseFill: control.accentFilled ? Theme.tokens.accent
            : control.checked
            ? (control.customFill ? Qt.tint(control.restFill, Theme.tokens.layerWell) : Theme.tokens.surfaceOverlay)
            : control.variantFill
        readonly property color statusFill: control.actionFeedback && control.actionPhase !== "idle" ? Qt.tint(baseFill, Qt.alpha(Theme.tokens[Feedback.inkRole(control.actionPhase)], 0.12))
            : control.error ? Qt.tint(baseFill, Qt.alpha(Theme.tokens.error, 0.12)) : baseFill
        readonly property real stateLayer: control.down ? Metrics.statePressed : control.hovered ? Metrics.stateHover : 0
        radius: Metrics.radiusPill
        // A quiet button has no fill at rest, so its state layer is drawn on nothing.
        readonly property color stateInk: control.accentFilled ? Theme.tokens.onAccent : control.ink
        color: stateLayer > 0 ? (control.quiet && control.actionPhase === "idle" ? Qt.alpha(stateInk, stateLayer) : Qt.tint(statusFill, Qt.alpha(stateInk, stateLayer))) : statusFill
        border.width: control.visualFocus ? Metrics.focusRing : control.error ? 1 : 0
        border.color: control.error && !control.visualFocus ? Qt.alpha(Theme.tokens.error, 0.7) : Theme.tokens.accent
        opacity: control.enabled || control.pending ? 1 : Metrics.stateDisabled
        Behavior on opacity { enabled: !Theme.tokens.reducedMotion; NumberAnimation { duration: Motion.state } }
    }
}
