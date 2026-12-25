import QtQuick
import "../../components"
import "../../theme"

// Keeps every calendar date, source and event reachable without a pointer.
PentadButton {
    id: button
    property color rest: "transparent"
    ink: Theme.tokens.text
    property bool leading: false
    property bool strong: false
    property bool small: false
    property bool filledFocus: false
    property bool capsule: false
    readonly property bool focusFill: filledFocus && button.visualFocus
    readonly property color labelInk: focusFill ? Theme.tokens.surface : ink
    readonly property color supportInk: focusFill ? Theme.tokens.surface : Theme.tokens.textMuted
    readonly property color stateFill: focusFill ? Theme.tokens.text
        : down || visualFocus ? Qt.tint(rest, Theme.tokens.layerPressed)
        : hovered ? Qt.tint(rest, Theme.tokens.layerHover) : rest
    property int inset: Metrics.space2
    Accessible.name: accessibleName
    hoverEnabled: true
    focusPolicy: Qt.StrongFocus
    padding: 0
    background: Rectangle {
        radius: button.capsule ? height / 2 : Metrics.radiusSmall
        color: button.stateFill
    }
    contentItem: PentadText {
        text: button.text
        role: button.small ? "caption" : "body"
        color: button.labelInk
        font.weight: button.strong ? Font.DemiBold : Font.Normal
        horizontalAlignment: button.leading ? Text.AlignLeft : Text.AlignHCenter
        leftPadding: button.leading ? button.inset : 0
        rightPadding: button.leading ? button.inset : 0
        verticalAlignment: Text.AlignVCenter
        wrapMode: Text.NoWrap
        elide: Text.ElideRight
    }
}
