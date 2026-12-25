import QtQuick
import "../logic/frame-clock.mjs" as ClockLogic

// FrameAnimation's place for motion that must run at the screen's own rate. Qt steps FrameAnimation
// (and every other animation) from one timer for the whole program, which ticks at the rate of the
// first screen it learned about, or every 16 ms while several windows are open: on a faster screen
// all motion then shows about 60 steps a second. This steps once for every frame its own window
// shows instead, so a spring moves at 144, 240 or 300 steps a second where the screen does.
//
// It is used as FrameAnimation is: `running`, `frameTime` (seconds), `onTriggered`. It must be a
// child of an item in the window (an invisible one is fine, and takes no room in a row or layout).
// Before its window shows frames, and whenever no frame came for two timer ticks (a hidden or
// covered window), the program's timer steps it, as FrameAnimation would have.
Item {
    id: clock
    property bool running: false
    property real frameTime: 0
    signal triggered

    visible: false
    width: 0
    height: 0

    readonly property var shownWindow: Window.window
    // The window's frame interval as measured so far; it is kept from one run to the next.
    property var pace: ClockLogic.startPace
    property real lastFrame: 0
    // Wall-clock milliseconds when it started, and the seconds stepped since.
    property real startedAt: 0
    property real stepped: 0
    property int quietTicks: 0

    function owed() {
        return (Date.now() - startedAt) / 1000 - stepped;
    }
    function step(seconds) {
        if (!(seconds > 0))
            return;
        stepped += seconds;
        frameTime = seconds;
        triggered();
    }
    onRunningChanged: {
        if (!running)
            return;
        startedAt = Date.now();
        stepped = 0;
        quietTicks = 0;
        lastFrame = 0;
        if (shownWindow)
            shownWindow.update();
    }
    Connections {
        target: clock.running ? clock.shownWindow : null
        ignoreUnknownSignals: true
        function onFrameSwapped() {
            if (!clock.running)
                return;
            clock.quietTicks = 0;
            const now = Date.now();
            if (clock.lastFrame > 0)
                clock.pace = ClockLogic.nextPace(clock.pace, (now - clock.lastFrame) / 1000);
            clock.lastFrame = now;
            clock.step(ClockLogic.paceStep(clock.pace, clock.owed()));
            // The next frame, also when this step changed nothing that is drawn.
            if (clock.running && clock.shownWindow)
                clock.shownWindow.update();
        }
    }
    FrameAnimation {
        running: clock.running
        onTriggered: {
            if (++clock.quietTicks < 2)
                return;
            clock.lastFrame = 0;
            clock.step(Math.min(ClockLogic.maxStep, Math.max(0, clock.owed())));
        }
    }
}
