pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Effects
import "../theme"

Item {
    id: root
    property string source: ""
    property string accessibleName: ""
    property int pixelSize: Metrics.panelIcon
    property color color: Theme.tokens.textStrong
    property bool symbolic: true
    property bool preserveLuminance: false
    // How much larger the icon ends up on screen than its pixelSize because an ancestor is scaled
    // (a surface laid out at one size and zoomed as a whole, like the game hub). The picture is drawn
    // at that size, so it stays sharp instead of being stretched from a small one.
    property real rasterScale: 1
    readonly property alias imageStatus: glyphImage.status
    implicitWidth: pixelSize
    implicitHeight: pixelSize
    Accessible.name: accessibleName
    Accessible.role: Accessible.Graphic
    // An icon without a name is decoration: its button or row is what a screen reader announces.
    Accessible.ignored: accessibleName === ""
    Image {
        id: glyphImage
        anchors.fill: parent
        source: root.source
        sourceSize.width: Math.ceil(root.pixelSize * root.rasterScale)
        sourceSize.height: Math.ceil(root.pixelSize * root.rasterScale)
        fillMode: Image.PreserveAspectFit
        smooth: true
        layer.enabled: root.symbolic
        // The tint is drawn into a texture of the item's size unless told otherwise.
        layer.textureSize: root.rasterScale > 1 ? Qt.size(Math.ceil(width * root.rasterScale * Screen.devicePixelRatio), Math.ceil(height * root.rasterScale * Screen.devicePixelRatio)) : Qt.size(0, 0)
        layer.effect: root.preserveLuminance ? luminanceTint : symbolicTint
        Accessible.ignored: true
    }
    Component {
        id: symbolicTint
        MultiEffect {
            opacity: root.color.a
            brightness: 1
            colorization: 1
            colorizationColor: root.color
        }
    }
    Component {
        id: luminanceTint
        ShaderEffect {
            property var source
            property color tint: root.color
            fragmentShader: Qt.resolvedUrl('../assets/shaders/tray-tint.frag.qsb')
        }
    }
}
