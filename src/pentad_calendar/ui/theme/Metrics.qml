pragma Singleton
import QtQuick
import QtQml
import "../logic/theme.mjs" as ThemeLogic

QtObject {
    readonly property int textCaption: 12
    readonly property int textBody: 14
    readonly property int textSection: 16
    readonly property int textTitle: 20
    // The title of a settings page: one size above everything else in the window.
    readonly property int textDisplay: 32
    // The big number on a Settings hero card (volume, battery).
    readonly property int textHero: 48
    // The spacing scale (base 4). Gaps, margins and paddings use these instead of literals.
    readonly property int space1: 4
    readonly property int space2: 8
    readonly property int space3: 12
    readonly property int space4: 16
    readonly property int space5: 24
    readonly property int space6: 32
    // State layers: the share of the foreground laid over a control's resting fill. The strengths
    // are the palette's layers (logic/theme.mjs); `Theme.tokens.layer*` are the same as colours.
    readonly property real stateHover: ThemeLogic.layers.hover
    readonly property real statePressed: ThemeLogic.layers.pressed
    // A resting fill that holds something: an icon disc, an empty cover.
    readonly property real stateWell: ThemeLogic.layers.well
    // Everything that cannot be used right now drops to this one strength: the faint ink's, the
    // weakest that still reads on every tonal level (45 % dark, 35 % light). A label drawn in
    // `text` at this strength is `Theme.tokens.textFaint`.
    readonly property real stateDisabled: Qt.color(Theme.tokens.textFaint).a
    // The keyboard focus ring: one width for every control.
    readonly property int focusRing: 2
    // A selected item's resting layer: tonal elevation one step above its surroundings (the Settings
    // sidebar is the exception: its current page is an accent capsule).
    readonly property real stateSelected: ThemeLogic.layers.selected
    // The empty track of a switch: the share of the foreground laid over whatever is behind it, so
    // the track reads on every tonal level.
    readonly property real trackRest: ThemeLogic.layers.track
    readonly property int controlSmall: 28
    readonly property int controlMedium: 34
    readonly property int controlLarge: 44
    readonly property int radiusSmall: 6
    readonly property int radiusMedium: 8
    readonly property int radiusLarge: 16
    readonly property int radiusPill: 9999
    readonly property int radiusPopover: 16
    readonly property int radiusCard: 14
    readonly property int radiusMicro: 6
    readonly property int radiusTag: 4
    // Control center: use the selector disc as the leading column also for network
    // utilities without a disc, their section heading and the one Wi-Fi editor.
    readonly property int selectorDisc: 32
    readonly property int networkListInset: space2
    readonly property int networkListGlyphX: networkListInset + selectorDisc / 2
    readonly property int networkListLabelX: networkListInset + selectorDisc + space3
    readonly property int settingsInset: 8
    readonly property int settingsNavItem: 32
    readonly property int settingsRailItem: 40
    readonly property int settingsNavWidth: 240
    // Expanding the navigation must leave this much space for the settings page itself.
    readonly property int settingsPageMinWithNavigation: 640
    readonly property int settingsRailWidth: 56
    // The settings grid. A single-line row is `settingsRowMinHeight` tall and holds a `controlSmall`
    // control. The label starts and the control ends `settingsRowInset` from the card edge; the
    // gutter that leaves on the leading side belongs to the changed marker. A field, and a slider
    // with its number box, is `settingsFieldWidth` wide.
    readonly property int settingsRowMinHeight: 44
    readonly property int settingsRowInset: 24
    readonly property int settingsFieldWidth: 240
    // The shape of a field on a settings row: a capsule like the controls beside it, or (false) the
    // shell-wide 6 px rectangle of `PentadTextField`.
    readonly property bool settingsFieldCapsule: true
    // The settings page as a bento grid: cards sit in up to two columns `settingsCardGap` apart,
    // and a page pairs half-width cards only when each half gets at least `settingsHalfMin`.
    readonly property int settingsCardGap: 16
    readonly property int settingsHalfMin: 340
    // A switch drawn as a tile (Spotlight sources, bar tools): the least width and the height.
    readonly property int settingsTileMin: 132
    readonly property int settingsTileHeight: 88
    // A live stand (PentadStand) is a side menu's width (390) plus its inset on each side, so a
    // widget stands on it at the size it has in the shell.
    readonly property int standWidth: 422
    // The settings window grows to this size on screens that have room for it.
    readonly property int settingsWindowWidth: 1200
    readonly property int settingsWindowHeight: 780
    readonly property int radiusRow: 16
    readonly property int radiusBlock: attachedRadius - activityPadding
    readonly property int panelControl: 28
    readonly property int panelFont: 14
    readonly property int panelIcon: 16
    readonly property int exposedFont: 16
    readonly property int exposedIcon: 18
    readonly property int menuIcon: 26
    readonly property int menuActionIcon: 24
    readonly property int chevronIcon: 20
    readonly property int statusIcon: 20
    readonly property int trayIcon: 20
    readonly property int logo: 28
    readonly property int tooltipDelay: 700
    readonly property int tooltipLeaveGrace: 160
    readonly property int barTooltipCompactWidth: 96
    readonly property int barTooltipCompactHeight: 28
    readonly property int barTooltipLabelWidth: 160
    readonly property int barTooltipLabelHeight: 28
    readonly property int barTooltipStatusWidth: 240
    readonly property int barTooltipStatusHeight: 48
    readonly property int panelIconWeight: 300
    readonly property int metricCircle: 20
    readonly property int moduleGap: 4
    readonly property int centerGap: 4
    readonly property int statusGap: 8
    readonly property int metricGap: 4
    readonly property int metricGroupGap: 8
    readonly property int capsulePadding: 4
    readonly property int attachedShoulder: 32
    readonly property int attachedRadius: 32
    // One quiet shadow for floating shell surfaces: 0 6px 18px black, at 16 % on the light theme.
    // A dark surface over dark content needs a stronger one to read as lifted, so the dark theme
    // draws it at 40 %. The room is the transparent margin a window keeps on its free edges so the
    // blur is never clipped.
    readonly property int overlayShadowOffset: 6
    readonly property int overlayShadowBlur: 18
    readonly property real overlayShadowOpacity: Theme.config.appearance === "dark" ? 0.4 : 0.16
    // Measured fade: below one 8-bit level by about 30 px under the edge; 32 matches the shell's shadow allowance.
    readonly property int overlayShadowRoom: 32
    // A held item (the drag chip) floats higher than a surface: a deeper, darker shadow, and the
    // room its card keeps free for that shadow and its lean.
    readonly property int heldShadowOffset: 5
    readonly property int heldShadowBlur: 10
    readonly property real heldShadowOpacity: 0.26
    readonly property int heldShadowRoom: 36
    // The lock screen's clock is the one display-size text; everything else keeps the four roles.
    readonly property int lockClock: textDisplay * 3
    readonly property int lockCardWidth: 400
    readonly property int welcomeCardWidth: 760
    readonly property int welcomeCardHeight: 720
    readonly property int activityPadding: 12
    readonly property int attachedRim: 4
    // The tallest the bar's centre island draws from the top edge: the karaoke focus card and its rims.
    readonly property int islandReach: 88
}
