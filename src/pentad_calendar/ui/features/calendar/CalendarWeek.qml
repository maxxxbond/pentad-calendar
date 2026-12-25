pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../../components"
import "../../theme"
import "../../logic/organizer.mjs" as Org
import "../../logic/calendar-workspace.mjs" as Dates

Item {
    id: page
    required property var calendar
    readonly property var axis: Dates.weekAxis(calendar.week)
    readonly property int extraMinutes: axis ? axis.repeat : 0
    readonly property int gutter: axis ? (width < 550 ? 90 : 104) : (width < 550 ? 39 : 52)
    readonly property real dayWidth: Math.max(1, (width - gutter - Metrics.space1) / 7)
    readonly property int hourHeight: width < 550 ? 49 : 56
    readonly property int laneGap: Metrics.space1
    readonly property int minimumTitleWidth: 48
    readonly property int allDayRowHeight: Metrics.space5
    readonly property bool multipleAllDay: dayRows.some(rows => rows.filter(event => event.allDay).length > 1)
    readonly property int allDayHeight: allDayRowHeight * (multipleAllDay ? 2 : 1) + Metrics.space2
    readonly property var dayRows: calendar.week.map(date => Org.eventsForDay(calendar.visibleEvents, date))
    readonly property bool anyAllDay: dayRows.some(rows => rows.some(e => e.allDay))
    function scrollToDate() {
        const event = calendar.organizer.calendarAppEvent;
        const date = event && Dates.dateOf(event);
        const relevant = date && !event.allDay && calendar.isSelected(event);
        const minute = relevant ? Math.max(0, Dates.axisMinute(date, date, axis) - 120)
            : 480 + (axis && axis.insertAt <= 480 ? extraMinutes : 0);
        scroll.contentY = Math.max(0, Math.min(scroll.contentHeight - scroll.height, minute * hourHeight / 60));
    }
    Component.onCompleted: Qt.callLater(scrollToDate)
    Connections {
        target: page.calendar.organizer
        function onCalendarAppRouteRequested() { Qt.callLater(page.scrollToDate); }
    }
    ColumnLayout {
        anchors.fill: parent; spacing: 0
        Row {
            Layout.fillWidth: true
            Item { width: page.gutter; height: 1 }
            Repeater {
                model: page.calendar.week
                delegate: CalendarChoice {
                    id: heading
                    required property var modelData
                    readonly property string key: Org.dayKey(modelData)
                    objectName: "calendar-week-" + key
                    width: page.dayWidth; height: Metrics.controlLarge + Metrics.space2
                    filledFocus: true
                    accessibleName: page.calendar.dateLabel(modelData, "dddd d MMMM yyyy")
                    onClicked: page.calendar.pickDay(modelData)
                    contentItem: Column {
                        topPadding: Metrics.space1; spacing: Metrics.space1 / 2
                        PentadText {
                            width: parent.width; horizontalAlignment: Text.AlignHCenter; role: "caption"; wrapMode: Text.NoWrap
                            color: heading.supportInk
                            text: page.calendar.dateLabel(heading.modelData, "ddd")
                        }
                        Rectangle {
                            width: Metrics.controlSmall; height: width; radius: width / 2; anchors.horizontalCenter: parent.horizontalCenter
                            color: !heading.focusFill && heading.key === page.calendar.shownKey ? Theme.tokens.surfaceOverlay : "transparent"
                            PentadText {
                                anchors.centerIn: parent; font.weight: Font.DemiBold
                                color: heading.focusFill ? heading.labelInk : heading.key === page.calendar.todayKey ? Theme.tokens.accent : Theme.tokens.text
                                text: String(heading.modelData.getDate())
                            }
                        }
                    }
                }
            }
        }
        Row {
            Layout.fillWidth: true; visible: page.anyAllDay
            Item {
                width: page.gutter; height: page.allDayHeight
                PentadText {
                    anchors.fill: parent; anchors.rightMargin: Metrics.space1; horizontalAlignment: Text.AlignRight
                    verticalAlignment: Text.AlignVCenter; wrapMode: Text.Wrap
                    role: "caption"; color: Theme.tokens.textMuted; text: page.calendar.tr("All day")
                }
            }
            Repeater {
                model: page.calendar.week
                delegate: Column {
                    id: allDay
                    required property var modelData
                    required property int index
                    readonly property var entries: page.dayRows[index].filter(e => e.allDay)
                    width: page.dayWidth; height: page.allDayHeight; spacing: Metrics.space1
                    CalendarChoice {
                        id: first
                        readonly property var event: allDay.entries.length ? allDay.entries[0] : null
                        objectName: "calendar-all-day-event"
                        visible: event !== null; width: parent.width - page.laneGap; height: page.allDayRowHeight
                        filledFocus: true
                        text: event ? event.title : ""; leading: true; small: true
                        rest: page.calendar.isSelected(event) ? Theme.tokens.surfaceOverlay : Theme.tokens.surfaceRaised
                        inset: Metrics.space3
                        accessibleName: page.calendar.tr("All day") + " · " + text
                        onClicked: page.calendar.pickEvent(event, allDay.modelData)
                        Rectangle {
                            anchors.left: parent.left
                            anchors.leftMargin: Metrics.space1
                            anchors.verticalCenter: parent.verticalCenter
                            width: Metrics.space1
                            height: width
                            radius: width / 2
                            color: first.focusFill ? first.labelInk : page.calendar.marker(first.event, first.rest)
                        }
                    }
                    CalendarChoice {
                        visible: allDay.entries.length > 1; width: parent.width - page.laneGap; height: page.allDayRowHeight
                        filledFocus: true; ink: Theme.tokens.textMuted
                        small: true; leading: true; inset: Metrics.space1
                        text: page.calendar.tr("+{count} more", {count: Math.max(0, allDay.entries.length - 1)})
                        onClicked: page.calendar.showDayAgenda(allDay.modelData, visualFocus)
                    }
                }
            }
        }
        Flickable {
            id: scroll
            objectName: "calendar-week-scroll"
            Layout.fillWidth: true; Layout.fillHeight: true; Layout.minimumHeight: 0
            contentHeight: (1440 + page.extraMinutes) * page.hourHeight / 60; contentWidth: width
            clip: true; boundsBehavior: Flickable.StopAtBounds; flickableDirection: Flickable.VerticalFlick
            ScrollBar.vertical: ScrollBar { width: Metrics.space1 }
            Repeater {
                model: Dates.weekTicks(page.axis)
                delegate: Item {
                    id: hourTick
                    required property var modelData
                    y: modelData.minute * page.hourHeight / 60
                    width: scroll.width
                    height: Metrics.space5
                    PentadText {
                        width: page.gutter - Metrics.space1; y: 1
                        horizontalAlignment: Text.AlignRight; role: "caption"; color: Theme.tokens.textMuted
                        text: page.calendar.minuteLabel(hourTick.modelData.civil)
                            + (hourTick.modelData.offset === null ? "" : " " + Dates.offsetLabel(hourTick.modelData.offset))
                    }
                    Rectangle { x: page.gutter; width: parent.width - x; height: 1; color: Theme.tokens.layerHover }
                }
            }
            Repeater {
                model: page.calendar.week
                delegate: Rectangle {
                    id: track
                    required property int index
                    required property var modelData
                    readonly property string key: Org.dayKey(modelData)
                    x: page.gutter + index * page.dayWidth; width: page.dayWidth; height: scroll.contentHeight
                    color: key === page.calendar.shownKey ? Theme.tokens.layerWash : "transparent"
                    Rectangle { width: 1; height: parent.height; color: Theme.tokens.layerHover }
                    Repeater {
                        model: Dates.weekBlocks(page.dayRows[track.index], track.modelData, 34, track.width, page.laneGap, page.minimumTitleWidth, page.axis)
                        delegate: CalendarChoice {
                            id: block
                            required property var modelData
                            readonly property var entry: modelData.event
                            readonly property bool grouped: entry === null
                            readonly property bool selected: page.calendar.isSelected(entry)
                            readonly property real firstMinute: modelData.paintStartMinute
                            readonly property real lastMinute: modelData.paintEndMinute
                            readonly property real timeTop: (firstMinute - modelData.startMinute) * page.hourHeight / 60
                            readonly property real timeHeight: (lastMinute - firstMinute) * page.hourHeight / 60
                            readonly property bool crossesExtraSlot: !!page.axis && page.axis.day !== track.key
                                && firstMinute < page.axis.insertAt && lastMinute > page.axis.insertAt + page.extraMinutes
                            readonly property real beforeGap: crossesExtraSlot ? (page.axis.insertAt - firstMinute) * page.hourHeight / 60 : timeHeight
                            readonly property real afterGap: crossesExtraSlot ? (lastMinute - page.axis.insertAt - page.extraMinutes) * page.hourHeight / 60 : 0
                            readonly property real labelTop: crossesExtraSlot && afterGap > beforeGap ? timeTop + timeHeight - afterGap : timeTop
                            readonly property real labelRoom: Math.max(beforeGap, afterGap)
                            readonly property bool shortBlock: timeHeight < Metrics.space5
                            readonly property real shortLabelHeight: Math.min(height, Metrics.space5)
                            readonly property real shortLabelY: timeTop + Metrics.space1 + shortLabelHeight <= height
                                ? timeTop + Metrics.space1 : Math.max(0, timeTop - shortLabelHeight)
                            readonly property string label: grouped ? page.calendar.eventCount(modelData.count)
                                : shortBlock ? page.calendar.dayClock(Dates.dateOf(entry), track.modelData, false) + " · " + entry.title : entry.title
                            readonly property color markerInk: grouped ? Theme.tokens.textMuted : page.calendar.marker(entry, rest)
                            objectName: grouped ? "calendar-week-overflow-" + track.key : "calendar-week-event"
                            x: page.laneGap / 2 + modelData.offset * track.width
                            y: modelData.startMinute * page.hourHeight / 60
                            width: Math.max(1, track.width * modelData.fraction - page.laneGap)
                            height: (modelData.endMinute - modelData.startMinute) * page.hourHeight / 60
                            clip: true
                            filledFocus: true
                            text: label
                            accessibleName: grouped ? page.calendar.dateLabel(track.modelData, "dddd d MMMM")
                                + " · " + page.calendar.dayClock(Dates.dateOf(modelData.firstEvent), track.modelData, false)
                                + "–" + page.calendar.dayClock(Dates.dateOf(modelData.lastEvent, true), track.modelData, true) + " · " + label
                                : page.calendar.eventTime(entry) + " · " + entry.title
                            rest: selected || grouped ? Theme.tokens.surfaceOverlay : Theme.tokens.surfaceRaised
                            onClicked: {
                                if (grouped) page.calendar.showDayAgenda(track.modelData, visualFocus, modelData.firstEvent);
                                else page.calendar.pickEvent(entry, track.modelData);
                            }
                            onActiveFocusChanged: if (activeFocus && visualFocus) {
                                if (y < scroll.contentY) scroll.contentY = y;
                                else if (y + height > scroll.contentY + scroll.height) scroll.contentY = Math.max(0, y + height - scroll.height);
                            }
                            background: Item {
                                Rectangle {
                                    width: parent.width
                                    y: block.shortBlock ? block.shortLabelY : block.timeTop
                                    height: block.shortBlock ? block.shortLabelHeight : Math.max(0, block.timeHeight - 1)
                                    radius: Metrics.radiusSmall
                                    color: block.shortBlock && !block.hovered && !block.focusFill && !block.selected
                                        ? "transparent" : block.stateFill
                                }
                            }
                            contentItem: Item {
                                Rectangle {
                                    objectName: "calendar-week-time-marker"
                                    visible: block.shortBlock
                                    x: Metrics.space1
                                    y: block.timeTop
                                    width: Math.max(0, parent.width - 2 * x)
                                    height: Math.max(0, Math.min(Metrics.space1 / 2, parent.height - y))
                                    color: block.markerInk
                                }
                                Rectangle {
                                    visible: !block.shortBlock
                                    y: block.timeTop + Metrics.space1
                                    width: Metrics.space1 / 2
                                    height: Math.max(0, block.timeHeight - 2 * Metrics.space1)
                                    radius: width / 2
                                    color: block.focusFill ? block.labelInk : block.markerInk
                                }
                                Column {
                                    x: Metrics.space2
                                    y: (block.shortBlock ? block.shortLabelY : block.labelTop) + Metrics.space1
                                    width: Math.max(0, parent.width - 2 * Metrics.space2)
                                    PentadText {
                                        width: parent.width
                                        visible: !block.grouped && block.labelRoom >= 44 && block.width >= 56
                                        role: "caption"
                                        wrapMode: Text.NoWrap
                                        elide: Text.ElideRight
                                        text: block.entry ? page.calendar.dayClock(Dates.dateOf(block.entry), track.modelData, false) : ""
                                        color: block.supportInk
                                    }
                                    PentadText {
                                        width: parent.width
                                        role: "caption"
                                        color: block.labelInk
                                        font.weight: Font.DemiBold
                                        wrapMode: block.grouped || block.shortBlock ? Text.NoWrap : Text.WordWrap
                                        maximumLineCount: !block.grouped && block.width >= 58 && block.labelRoom >= 56 ? 2 : 1
                                        elide: Text.ElideRight
                                        text: block.grouped && block.width < 76
                                            ? page.calendar.tr("+{count}", {count: block.modelData.count}) : block.label
                                    }
                                }
                            }
                        }
                    }
                    Rectangle {
                        // This row is real only on the fold day. A quiet break separates the
                        // ordinary days' intervals on either side of the shared clock axis.
                        visible: !!page.axis && page.axis.day !== track.key
                        width: parent.width
                        y: page.axis ? page.axis.insertAt * page.hourHeight / 60 : 0
                        height: page.extraMinutes * page.hourHeight / 60
                        color: Theme.tokens.surface
                        Rectangle {
                            anchors.centerIn: parent
                            width: Metrics.space3
                            height: 1
                            color: Theme.tokens.layerHandle
                        }
                    }
                }
            }
        }
    }
}
