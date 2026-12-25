pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Shapes
import "../theme"
import "../logic/shape-morph.mjs" as MorphLogic

// A glyph that flows into the next one instead of being swapped for it: assign another glyph
// from logic/shapes.mjs and the outline morphs there on a spring, corner to corner. Turning
// back halfway keeps the speed it has. With reduced motion the new glyph simply appears.
//
// The glyph's unit box fills the item. Only a running morph does any work; at rest the path
// is a constant.
Item {
    id: root
    property var glyph: null
    property color color: Theme.tokens.text
    // The glyph to start from when the item appears, for something that grows out of a dot.
    property var enterFrom: null
    // The spring that carries the morph, as [stiffness, damping].
    property var spring: MorphLogic.morphSprings.shape
    readonly property bool morphing: pair !== null && !progress.settled

    // The matched pair being shown, or null while a single glyph rests.
    property var pair: null
    property var resting: null
    property bool ready: false
    readonly property string path: pair ? MorphLogic.morphPath(pair, progress.value, width, height)
        : resting ? MorphLogic.glyphPath(resting, width, height) : ""

    function retarget() {
        if (!ready || !glyph) return;
        if (pair && glyph === pair.to) {
            progress.target = 1;
        } else if (pair && glyph === pair.from) {
            progress.target = 0;
        } else {
            const from = pair ? (progress.target === 1 ? pair.to : pair.from) : resting;
            if (from === glyph) return;
            if (!from || from.length !== glyph.length || Theme.tokens.reducedMotion) {
                pair = null;
                resting = glyph;
                return;
            }
            pair = MorphLogic.morph(from, glyph);
            progress.target = 1;
            progress.jump(0);
        }
    }
    onGlyphChanged: retarget()
    Component.onCompleted: {
        resting = enterFrom || glyph;
        ready = true;
        retarget();
    }

    PentadSpring {
        id: progress
        stiffness: root.spring[0]
        damping: root.spring[1]
        target: 1
        value: 1
    }
    PentadFrameClock {
        running: root.visible && root.pair !== null && !progress.settled
        onTriggered: progress.advance(frameTime)
    }
    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            fillColor: root.color
            strokeColor: "transparent"
            strokeWidth: 0
            // Outlines of one glyph may overlap (the halves of the play triangle do).
            fillRule: ShapePath.WindingFill
            PathSvg {
                path: root.path || "M 0 0"
            }
        }
    }
}
