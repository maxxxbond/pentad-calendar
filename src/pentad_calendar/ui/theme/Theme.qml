pragma Singleton
import QtQuick
import QtQml
import "../logic/theme.mjs" as ThemeLogic
import "../logic/appearance.mjs" as Appearance

// The resolved theme. `document` is theme.json as saved, where appearance may be "auto"; `config` is
// the same with the appearance in effect now ("dark" or "light"), and `tokens` are its colours.
// In automatic mode a minute timer resolves again, so the switch also happens after a suspend.
QtObject {
    id: root

    property var document: ({
            appearance: "dark",
            accent: "#869677",
            fontFamily: "Geist",
            reducedMotion: false
        })
    property var config: ({
            appearance: "dark",
            accent: "#869677",
            fontFamily: "Geist",
            reducedMotion: false
        })
    readonly property var tokens: ThemeLogic.resolveTheme(config)
    readonly property bool automatic: document.appearance === "auto"
    // Geist ships with Pentad, so the default face does not depend on the fonts the system has installed.
    readonly property FontLoader geist: FontLoader {
        source: Qt.resolvedUrl("../assets/fonts/Geist-Variable.ttf")
    }
    readonly property FontLoader geistItalic: FontLoader {
        source: Qt.resolvedUrl("../assets/fonts/Geist-Italic-Variable.ttf")
    }

    // Of the palette's two inks, the one that reads better on `fill` (a swatch, a user colour).
    function inkOn(fill) {
        return ThemeLogic.isHexColor(fill) ? ThemeLogic.inkOn(fill, tokens.text, tokens.surface) : tokens.text;
    }

    // `fill` as an ink for the panels: a colour taken from elsewhere (a cover, an app) and drawn as text
    // or a glyph. The light theme deepens it until it reads on the raised level; the dark theme draws
    // such colours as they are.
    function readable(fill) {
        const hex = String(fill).length === 9 ? "#" + String(fill).slice(3) : String(fill);
        if (config.appearance !== "light" || !ThemeLogic.isHexColor(hex)) return fill;
        return ThemeLogic.deepenedOn(hex, tokens.surfaceRaised, ThemeLogic.contrastLevels.content);
    }

    function resolve(document) {
        const config = Appearance.resolvedAt(document, new Date());
        const next = ThemeLogic.resolveTheme(config);
        root.document = document;
        const settled = root.pendingConfig || root.config;
        if (JSON.stringify(config) === JSON.stringify(settled)) {
            root.started = true;
            return;
        }
        // The first theme the shell reads, reduced motion and changes that keep every colour apply at once.
        const fade = root.started && !config.reducedMotion && !root.tokens.reducedMotion
            && ThemeLogic.paletteChanged(root.tokens, next);
        root.started = true;
        if (!fade) {
            root.finishRecolor();
            root.config = config;
            return;
        }
        // A change is already on its way: the newest colours replace the ones it waits for.
        if (root.pendingConfig) {
            root.pendingConfig = config;
            return;
        }
        root.finishRecolor();
        root.recolorWaits = 0;
        root.capturing = false;
        root.recolorTicket += 1;
        // Set first: what waits for the new colours (the wallpaper's recoloured copy) reads
        // upcomingConfig and asks for time with waitRecolor() before the next turn.
        root.pendingConfig = config;
        waitTimer.restart();
        Qt.callLater(root.beginCapture);
    }

    // Recolouring (logic/theme.mjs recolorTransition): a palette change is drawn as a cross-fade
    // through a blur by every PentadRecolorVeil, instead of every binding snapping in one frame.
    // Three steps: what has to be ready in the new colours first (the wallpaper) waits with
    // waitRecolor(), at most waitTimeout; then recolorSerial asks the veils for a still picture of the
    // old colours (holdRecolor); then the colours change and recolorProgress runs 0..1.
    property bool started: false
    property var pendingConfig: null
    readonly property var upcomingConfig: pendingConfig !== null ? pendingConfig : config
    property bool capturing: false
    property int recolorWaits: 0
    property int recolorSerial: 0
    property int recolorHolds: 0
    property real recolorProgress: 1
    readonly property bool recoloring: pendingConfig !== null || recolorProgress < 1
    readonly property var recolorTransition: ThemeLogic.recolorTransition

    // Asks the change to wait. Returns a ticket for endWait(), or 0 when nothing waits; a ticket of an
    // earlier change (one that timed out or was replaced) ends nothing.
    property int recolorTicket: 0
    function waitRecolor() {
        if (pendingConfig === null || capturing)
            return 0;
        recolorWaits += 1;
        return recolorTicket;
    }
    function endWait(ticket) {
        if (ticket !== recolorTicket || recolorWaits <= 0)
            return;
        recolorWaits -= 1;
        if (recolorWaits === 0)
            Qt.callLater(beginCapture);
    }
    function beginCapture() {
        if (pendingConfig === null || capturing || recolorWaits > 0)
            return;
        waitTimer.stop();
        capturing = true;
        recolorHolds = 0;
        // Every open surface takes a still picture of itself in the old colours now (holdRecolor);
        // the colours change once all of them have one, or after captureTimeout at the latest.
        recolorSerial += 1;
        if (recolorHolds === 0)
            Qt.callLater(applyRecolor);
        else
            captureTimer.restart();
    }
    function holdRecolor() {
        if (pendingConfig !== null)
            recolorHolds += 1;
    }
    function releaseRecolor() {
        if (recolorHolds <= 0)
            return;
        recolorHolds -= 1;
        if (recolorHolds === 0)
            Qt.callLater(applyRecolor);
    }
    function applyRecolor() {
        if (pendingConfig === null || !capturing)
            return;
        captureTimer.stop();
        capturing = false;
        const config = pendingConfig;
        recolorProgress = 0;
        pendingConfig = null;
        root.config = config;
        // Started after the bindings have taken the new colours, so a slow re-evaluation does not eat
        // into the fade: the veils hold the old picture until it is over.
        recolorAnimation.restart();
    }
    function finishRecolor() {
        captureTimer.stop();
        waitTimer.stop();
        capturing = false;
        recolorWaits = 0;
        recolorAnimation.stop();
        if (pendingConfig !== null) {
            root.config = pendingConfig;
            pendingConfig = null;
        }
        recolorProgress = 1;
    }

    property Timer waitTimer: Timer {
        interval: root.recolorTransition.waitTimeout
        onTriggered: {
            root.recolorWaits = 0;
            root.recolorTicket += 1;
            root.beginCapture();
        }
    }
    property Timer captureTimer: Timer {
        interval: root.recolorTransition.captureTimeout
        onTriggered: root.applyRecolor()
    }
    property NumberAnimation recolorAnimation: NumberAnimation {
        target: root
        property: "recolorProgress"
        from: 0
        to: 1
        duration: root.recolorTransition.duration
        easing.type: Easing.Linear
    }

    property Timer clock: Timer {
        interval: 60000
        repeat: true
        running: root.automatic
        onTriggered: root.resolve(root.document)
    }
}
