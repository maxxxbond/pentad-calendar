import QtQuick
import QtQuick.Shapes
import QtQuick.Effects
import "../logic/continuous-corners.mjs" as CornerGeometry
import "../theme"

Item {
    id: root
    property color fill: Theme.tokens.surfaceRaised
    property color edge: "transparent"
    // The outline is one pixel; a keyboard focus edge passes Metrics.focusRing.
    property real edgeWidth: 1
    property real extent: Metrics.radiusLarge
    property real concaveShoulder: 0
    property real joinOffset: concaveShoulder
    property bool clipContent: true
    // How much larger the surface ends up on screen than its size because an ancestor is scaled (the
    // game hub zooms its 1080p layout): the content and its corner mask are drawn at that size, so
    // pictures and corners stay sharp instead of being stretched.
    property real rasterScale: 1
    readonly property size rasterSize: rasterScale > 1 ? Qt.size(Math.ceil(width * rasterScale * Screen.devicePixelRatio), Math.ceil(height * rasterScale * Screen.devicePixelRatio)) : Qt.size(0, 0)
    // Floating surfaces cast the shared overlay shadow; the caller keeps Metrics.overlayShadowRoom free around it.
    property bool castsShadow: false
    readonly property var cornerGeometry: CornerGeometry.surfaceGeometry(
        Math.max(0, width), Math.max(0, height), extent, concaveShoulder, joinOffset)
    // A true capsule with semicircular ends, for controls: at control height a continuous corner of
    // half the height reads as a rounded rectangle next to the buttons, which are true capsules.
    property bool capsule: false
    property string contour: capsule ? CornerGeometry.capsuleGeometry(Math.max(0, width), Math.max(0, height)).path
        : cornerGeometry.path
    default property alias content: contentHost.data
    containmentMask: surfaceShape

    // A same-colour copy of the silhouette casts the shadow, so the content mask below stays exact.
    Shape {
        anchors.fill: parent
        visible: root.castsShadow
        preferredRendererType: Shape.CurveRenderer
        layer.enabled: root.castsShadow
        layer.effect: OverlayShadowEffect {}
        ShapePath {
            fillColor: root.fill
            strokeColor: "transparent"
            PathSvg { path: root.contour || "M 0 0" }
        }
    }
    Shape {
        id: surfaceShape
        anchors.fill: parent
        containsMode: Shape.FillContains
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            fillColor: root.fill
            strokeColor: root.edge
            strokeWidth: root.edge.a === 0 ? 0 : root.edgeWidth
            PathSvg { path: root.contour || "M 0 0" }
        }
    }
    // The content's clip: the silhouette in opaque white, so its antialiased edge alone (not the fill's
    // own transparency) decides how much of an edge pixel shows; the mask below ramps over that edge,
    // so clipped corners are as smooth as the drawn shape instead of stepped.
    Shape {
        id: maskShape
        anchors.fill: parent
        visible: contentHost.layer.enabled
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            fillColor: Qt.alpha(root.fill, 1)
            strokeColor: "transparent"
            PathSvg { path: root.contour || "M 0 0" }
        }
    }
    ShaderEffectSource {
        id: contentMask
        sourceItem: contentHost.layer.enabled ? maskShape : null
        visible: false
        hideSource: true
        live: contentHost.layer.enabled
        textureSize: root.rasterSize
    }
    Item {
        id: contentHost
        anchors.fill: parent
        layer.enabled: root.clipContent && children.length > 0
        layer.textureSize: root.rasterSize
        layer.effect: MultiEffect {
            maskEnabled: true
            maskSource: contentMask
            maskThresholdMin: 0.5
            maskSpreadAtMin: 1
        }
    }
}
