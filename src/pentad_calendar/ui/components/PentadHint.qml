import QtQuick
import QtQuick.Controls.Basic
ToolTip { property bool shown: false; visible: shown && text.length > 0; delay: 500 }
