import QtQuick
import QtQuick.Controls.Basic
import "../theme"

// The text input of the tool template: looks like PentadTextField (one line, 44 px, tonal fill)
// and grows with the text up to `maximumHeight`, then scrolls. Text tools put it on top.
ScrollView {
    id: root
    property alias text: area.text
    property alias placeholderText: area.placeholderText
    property alias editor: area
    property string accessibleName: placeholderText
    property bool error: false
    property color fill: Theme.tokens.surfaceRaised
    property real maximumHeight: 112

    implicitWidth: 220
    implicitHeight: Math.max(Metrics.controlLarge, Math.min(maximumHeight, area.implicitHeight))
    clip: true
    ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

    TextArea {
        id: area
        readonly property bool visualFocus: activeFocus && (focusReason === Qt.TabFocusReason
            || focusReason === Qt.BacktabFocusReason || focusReason === Qt.ShortcutFocusReason)
        // One line sits centred in the 44 px field, like PentadTextField.
        topPadding: Math.round((Metrics.controlLarge - lineMetrics.height) / 2)
        bottomPadding: topPadding
        FontMetrics { id: lineMetrics; font: area.font }
        leftPadding: Metrics.space3; rightPadding: Metrics.space3
        wrapMode: TextEdit.Wrap
        color: Theme.tokens.text
        placeholderTextColor: Theme.tokens.textMuted
        selectionColor: Theme.tokens.accent
        selectedTextColor: Theme.tokens.surface
        font.family: Theme.tokens.fontFamily; font.pixelSize: Metrics.textBody
        Accessible.name: root.accessibleName
        Accessible.role: Accessible.EditableText
        background: ContinuousSurface {
            fill: area.activeFocus || area.hovered ? Qt.tint(root.fill, Theme.tokens.layerHover) : root.fill
            edge: root.error ? Qt.alpha(Theme.tokens.error, 0.7) : area.visualFocus ? Theme.tokens.accent : 'transparent'
            edgeWidth: area.visualFocus ? Metrics.focusRing : 1
            extent: Metrics.radiusSmall
            Behavior on fill { enabled: !Theme.tokens.reducedMotion; ColorAnimation { duration: Motion.short } }
        }
    }
}
