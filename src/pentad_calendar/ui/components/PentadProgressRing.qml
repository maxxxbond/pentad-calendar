pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import "../theme"
import "../logic/progress-ring.mjs" as RingLogic

// A progress ring: a faint track with a short arc turning on it, for work whose length is unknown (a
// tool reading text, a search being prepared). It takes no input. With reduced motion the arc stands
// still and breathes instead of turning. With `progress` (0..1) the arc stands still and fills instead.
// `shine` sends a short glint round the ring while it fills, so slow work still looks alive between
// two steps of progress; with reduced motion the glint is left out.
// `segments` above 1 says how many jobs are queued, the running one included: the ring then takes turns
// between the running job filling the whole ring and the queue, one segment per job with the running
// job's segment first and filling, flowing from one view to the other (logic/progress-ring.mjs). With
// reduced motion it stays on the queue view.
Item {
    id: root
    property bool running: visible
    property string accessibleName: "In progress"
    property color color: Theme.tokens.accent
    property real lineWidth: 2
    // How far the work is, 0..1, or a negative value while nobody can tell.
    property real progress: -1
    readonly property bool measured: progress >= 0
    property int segments: 1
    readonly property bool queued: measured && RingLogic.segmentCount(segments) > 1
    // Which view the ring is turning to, and how far it is (0 the running job, 1 the queue).
    property bool queueView: true
    property real split: queued && (queueView || Theme.tokens.reducedMotion) ? 1 : 0
    Behavior on split { PentadSpatialAnimation { speed: "slow" } }
    readonly property var arcs: RingLogic.ringSegments(segments, split)
    // The filled part, animated on its own so a step of progress glides while the ring changes view.
    property real shownProgress: Math.max(0, Math.min(1, progress))
    Behavior on shownProgress { enabled: root.measured && !Theme.tokens.reducedMotion; NumberAnimation { duration: Motion.state } }
    property bool shine: false
    readonly property bool shining: shine && running && measured && !Theme.tokens.reducedMotion
    // The glint has to show on the faint track and on the filled arc alike: on dark surfaces it is the
    // light ink, on light ones a tone halfway between the accent and the surface.
    readonly property color glintColor: Theme.config.appearance === "light"
        ? Qt.tint(color, Qt.alpha(Theme.tokens.surface, 0.45)) : Theme.tokens.textStrong
    implicitWidth: Metrics.panelIcon
    implicitHeight: Metrics.panelIcon
    Accessible.role: Accessible.ProgressBar
    Accessible.name: root.accessibleName
    Accessible.description: measured ? Math.round(progress * 100) + "%" : ""

    Timer {
        running: root.queued && root.running && !Theme.tokens.reducedMotion
        interval: root.queueView ? RingLogic.QUEUE_VIEW_MS : RingLogic.PROGRESS_VIEW_MS
        repeat: true
        onTriggered: root.queueView = !root.queueView
        onRunningChanged: if (!running) root.queueView = true
    }

    // The track of a measured ring, one arc per segment; segments that are still growing fade in so
    // their round caps never show as dots.
    Repeater {
        model: root.measured ? root.arcs.length : 0
        Shape {
            id: track
            required property int index
            readonly property var arc: root.arcs[index] || ({ start: -90, sweep: 0 })
            anchors.fill: parent
            preferredRendererType: Shape.CurveRenderer
            opacity: index === 0 ? 1 : Math.min(1, root.split * 2)
            ShapePath {
                // Split, the track carries the count, so it is drawn a little stronger.
                strokeColor: Qt.alpha(root.color, 0.25 + 0.15 * root.split)
                strokeWidth: root.lineWidth
                capStyle: root.queued ? ShapePath.RoundCap : ShapePath.FlatCap
                fillColor: "transparent"
                PathAngleArc {
                    centerX: track.width / 2
                    centerY: track.height / 2
                    radiusX: ring.radius
                    radiusY: ring.radius
                    startAngle: track.arc.start
                    sweepAngle: track.arc.sweep
                }
            }
        }
    }

    Shape {
        id: ring
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        readonly property real radius: (Math.min(width, height) - root.lineWidth) / 2
        ShapePath {
            strokeColor: root.measured ? "transparent" : Qt.alpha(root.color, 0.25)
            strokeWidth: root.lineWidth
            fillColor: "transparent"
            PathAngleArc {
                centerX: ring.width / 2
                centerY: ring.height / 2
                radiusX: ring.radius
                radiusY: ring.radius
                startAngle: 0
                sweepAngle: 360
            }
        }
        ShapePath {
            strokeColor: root.color
            strokeWidth: root.lineWidth
            capStyle: ShapePath.RoundCap
            fillColor: "transparent"
            PathAngleArc {
                centerX: ring.width / 2
                centerY: ring.height / 2
                radiusX: ring.radius
                radiusY: ring.radius
                startAngle: root.measured ? root.arcs[0].start : -90
                sweepAngle: root.measured ? Math.max(4, root.arcs[0].sweep * root.shownProgress) : 80
            }
        }
        rotation: 0
        RotationAnimator on rotation {
            running: root.running && !root.measured && !Theme.tokens.reducedMotion
            onStopped: ring.rotation = 0
            from: 0
            to: 360
            duration: Motion.longDuration * 3
            loops: Animation.Infinite
        }
    }
    // The glint: a bright head with a tail that fades behind it, drawn as short segments of falling
    // strength, turning once round the ring in about a second and a half.
    Shape {
        id: glint
        objectName: "progress-ring-glint"
        anchors.fill: parent
        visible: root.shining && opacity > 0
        opacity: 1 - root.split
        preferredRendererType: Shape.CurveRenderer
        readonly property real radius: ring.radius
        GlintSegment { step: 0 }
        GlintSegment { step: 1 }
        GlintSegment { step: 2 }
        GlintSegment { step: 3 }
        GlintSegment { step: 4 }
        GlintSegment { step: 5 }
        GlintSegment { step: 6 }
        GlintSegment { step: 7 }
        GlintSegment { step: 8 }
        GlintSegment { step: 9 }
        GlintSegment { step: 10 }
        GlintSegment { step: 11 }
        rotation: 0
        RotationAnimator on rotation {
            running: root.shining
            onStopped: glint.rotation = 0
            from: 0
            to: 360
            duration: Motion.longDuration * 5
            loops: Animation.Infinite
        }
    }

    component GlintSegment: ShapePath {
        id: segment
        property int step: 0
        readonly property real span: 5
        strokeColor: Qt.alpha(root.glintColor, 0.95 * Math.pow(1 - segment.step / 12, 2))
        strokeWidth: root.lineWidth
        capStyle: ShapePath.FlatCap
        fillColor: "transparent"
        PathAngleArc {
            centerX: glint.width / 2
            centerY: glint.height / 2
            radiusX: glint.radius
            radiusY: glint.radius
            startAngle: -90 - (segment.step + 1) * segment.span
            sweepAngle: segment.span
        }
    }

    // In reduced motion the indeterminate arc stays still, without a repeating opacity pulse.
}
