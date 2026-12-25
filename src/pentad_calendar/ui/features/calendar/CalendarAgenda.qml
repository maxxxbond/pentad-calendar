pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../../components"
import "../../theme"
import "../../logic/calendar-workspace.mjs" as Dates
import "../../logic/organizer.mjs" as Org

Item {
    id: page
    required property var calendar
    readonly property var day: !calendar.searching && calendar.agendaDayKey ? Org.parseDayKey(calendar.agendaDayKey) : null
    readonly property var groups: Dates.agendaGroups(calendar.visibleEvents,
        day ? [day] : calendar.month.filter(d => d.getMonth() === calendar.shownDate.getMonth()))
    property Item firstAgendaEvent: null
    property Item anchoredEvent: null
    property string positionedAnchor: ""
    function takeRequestedFocus() {
        const key = calendar.agendaAnchor;
        const target = key ? anchoredEvent : firstAgendaEvent;
        if (!target || !target.enabled || events.height <= 0) return;
        if (key && positionedAnchor !== key) {
            const point = target.mapToItem(events.contentItem, 0, 0);
            events.contentY = Math.max(events.originY, Math.min(point.y - Metrics.space1,
                events.originY + events.contentHeight - events.height));
            positionedAnchor = key;
        }
        if (calendar.agendaKeyboardFocus) {
            target.forceActiveFocus(Qt.TabFocusReason);
            calendar.agendaKeyboardFocus = false;
        }
    }
    Connections {
        target: page.calendar
        function onAgendaKeyboardFocusChanged() { Qt.callLater(page.takeRequestedFocus); }
        function onAgendaAnchorChanged() { page.positionedAnchor = ""; Qt.callLater(page.takeRequestedFocus); }
    }
    ColumnLayout {
        anchors.fill: parent; anchors.margins: Metrics.space3; spacing: Metrics.space2
        RowLayout {
            Layout.fillWidth: true; visible: page.calendar.searching || page.day !== null
            PentadText {
                Layout.fillWidth: true; role: "caption"; color: Theme.tokens.textMuted
                text: page.day ? page.calendar.dateLabel(page.day, "dddd d MMMM") : page.calendar.tr("Results for “{query}”", {query: page.calendar.query})
            }
            PentadButton { text: page.calendar.tr("Clear"); variant: "quiet"; onClicked: { page.calendar.query = ""; page.calendar.changeMode("agenda"); } }
        }
        ListView {
            id: events
            Layout.fillWidth: true; Layout.fillHeight: true; clip: true
            model: page.groups
            spacing: Metrics.space4
            onHeightChanged: Qt.callLater(page.takeRequestedFocus)
            ScrollBar.vertical: ScrollBar {}
            delegate: Column {
                id: group
                required property var modelData
                required property int index
                width: ListView.view.width; spacing: Metrics.space1
                PentadText {
                    visible: page.day === null
                    text: page.calendar.dateLabel(group.modelData.date, "dddd, d MMMM")
                    font.weight: Font.DemiBold; leftPadding: Metrics.space2
                }
                Repeater {
                    model: group.modelData.rows
                    onItemAdded: function(index, item) {
                        if (group.index === 0 && index === 0) page.firstAgendaEvent = item;
                        if (page.calendar.agendaAnchor !== "" && Dates.identity(group.modelData.rows[index]) === page.calendar.agendaAnchor) page.anchoredEvent = item;
                        if (item === page.firstAgendaEvent || item === page.anchoredEvent) Qt.callLater(page.takeRequestedFocus);
                    }
                    onItemRemoved: function(index, item) {
                        if (page.firstAgendaEvent === item) page.firstAgendaEvent = null;
                        if (page.anchoredEvent === item) page.anchoredEvent = null;
                    }
                    delegate: CalendarChoice {
                        id: entry
                        required property var modelData
                        readonly property bool anchored: page.calendar.agendaAnchor !== "" && Dates.identity(modelData) === page.calendar.agendaAnchor
                        width: group.width; height: Metrics.controlLarge
                        objectName: "calendar-agenda-event"
                        filledFocus: true
                        accessibleName: page.calendar.eventTime(modelData) + " · " + modelData.title
                        rest: anchored || page.calendar.isSelected(modelData) ? Theme.tokens.surfaceOverlay : Theme.tokens.surfaceRaised
                        onClicked: page.calendar.pickEvent(modelData, group.modelData.date)
                        contentItem: RowLayout {
                            spacing: Metrics.space2
                            Item { implicitWidth: Metrics.space2 }
                            Rectangle { implicitWidth: 3; implicitHeight: Metrics.space4; radius: width / 2; color: entry.focusFill ? entry.labelInk : page.calendar.marker(entry.modelData, entry.rest) }
                            PentadText { role: "caption"; color: entry.supportInk; text: page.calendar.eventTime(entry.modelData) }
                            PentadText { Layout.fillWidth: true; Layout.minimumWidth: 0; color: entry.labelInk; text: entry.modelData.title; wrapMode: Text.NoWrap; elide: Text.ElideRight }
                            Item { implicitWidth: Metrics.space2 }
                        }
                    }
                }
            }
            PentadText {
                anchors.centerIn: parent; visible: page.groups.length === 0
                text: page.calendar.searching ? page.calendar.tr("No matching events this month") : page.calendar.tr("No events")
                color: Theme.tokens.textMuted
            }
        }
    }
}
