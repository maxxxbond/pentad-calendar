import QtQuick

// A passive cursor hint for clickable controls. It does not own hover, taps or drags.
HoverHandler {
    property bool actionable: !!parent && parent.enabled
    enabled: actionable
    cursorShape: Qt.PointingHandCursor
}
