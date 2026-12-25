pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import "../../components"
import "../../theme"
import "../../logic/organizer.mjs" as Org

Item {
    id: page
    required property var calendar
    readonly property int weekdayHeight: Metrics.space5
    readonly property int dateHeight: Metrics.controlSmall
    readonly property int eventHeight: Metrics.space5
    readonly property int columnGap: Metrics.space1
    readonly property int rowInset: Metrics.space1
    readonly property int cellMinimum: dateHeight + 2 * rowInset
    readonly property int weeks: calendar.month.length / 7

    CalendarDateNavigation { id: dateNavigation; calendar: page.calendar; dates: dateRepeater }
    Row {
        id: headings
        anchors { top: parent.top; left: parent.left; right: parent.right; margins: Metrics.space3 }
        height: page.weekdayHeight
        spacing: page.columnGap
        Repeater {
            model: page.calendar.month.slice(0, 7)
            delegate: PentadText {
                required property var modelData
                width: Math.max(0, (headings.width - 6 * page.columnGap) / 7)
                height: page.weekdayHeight
                leftPadding: Metrics.space2
                text: page.calendar.dateLabel(modelData, "ddd")
                role: "caption"
                color: Theme.tokens.textMuted
                elide: Text.ElideRight
                wrapMode: Text.NoWrap
            }
        }
    }

    Flickable {
        id: weeksScroll
        anchors {
            top: headings.bottom
            bottom: parent.bottom
            left: headings.left
            right: headings.right
            bottomMargin: Metrics.space1
        }
        clip: true
        contentWidth: width
        contentHeight: weeksGrid.height
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: ScrollBar { width: Metrics.space1 }

        Grid {
            id: weeksGrid
            width: weeksScroll.width
            columns: 7
            columnSpacing: page.columnGap

            Repeater {
                id: dateRepeater
                model: page.calendar.month
                delegate: Rectangle {
                    id: day
                    required property var modelData
                    readonly property alias dateControl: dateChoice
                    readonly property string key: Org.dayKey(modelData)
                    readonly property bool selected: key === page.calendar.shownKey
                    readonly property bool today: key === page.calendar.todayKey
                    readonly property bool inMonth: modelData.getMonth() === page.calendar.shownDate.getMonth()
                    readonly property var rows: Org.eventsForDay(page.calendar.visibleEvents, modelData)
                    readonly property int slots: Math.max(0, Math.min(3, Math.floor(
                        (height - page.cellMinimum) / (page.eventHeight + Metrics.space1))))
                    readonly property int shown: rows.length > slots ? Math.max(0, slots - 1) : rows.length
                    width: Math.max(0, (weeksGrid.width - 6 * page.columnGap) / 7)
                    height: Math.max(page.cellMinimum, weeksScroll.height / page.weeks)
                    radius: Metrics.radiusMedium
                    color: selected ? Theme.tokens.surfaceRaised : "transparent"
                    clip: true
                    Rectangle {
                        width: parent.width
                        height: 1
                        color: Theme.tokens.layerHover
                    }
                    Column {
                        anchors.fill: parent
                        anchors.margins: page.rowInset
                        spacing: Metrics.space1
                        CalendarChoice {
                            id: dateChoice
                            width: parent.width
                            height: page.dateHeight
                            objectName: "calendar-month-" + day.key
                            leading: true
                            filledFocus: true
                            focusPolicy: activeFocus || day.key === dateNavigation.tabKey ? Qt.StrongFocus : Qt.ClickFocus
                            Keys.onPressed: event => dateNavigation.handle(day.modelData, event, weeksGrid.effectiveLayoutDirection === Qt.RightToLeft)
                            strong: day.selected || day.today
                            rest: day.today ? Theme.tokens.surfaceOverlay : "transparent"
                            ink: day.inMonth || day.today ? Theme.tokens.text : Theme.tokens.textMuted
                            text: String(day.modelData.getDate())
                            accessibleName: page.calendar.dateLabel(day.modelData, "dddd d MMMM yyyy")
                                + (day.rows.length ? " · " + page.calendar.eventCount(day.rows.length) : "")
                            Accessible.selectable: true
                            Accessible.selected: day.selected
                            onClicked: page.calendar.showDayAgenda(day.modelData, visualFocus)
                            onVisualFocusChanged: if (visualFocus) {
                                if (day.y < weeksScroll.contentY) weeksScroll.contentY = day.y;
                                else if (day.y + height > weeksScroll.contentY + weeksScroll.height)
                                    weeksScroll.contentY = day.y + height - weeksScroll.height;
                            }
                            Rectangle {
                                objectName: "calendar-month-presence-" + day.key
                                visible: day.rows.length > 0 && day.slots === 0
                                anchors.right: parent.right
                                anchors.rightMargin: Metrics.space2
                                anchors.verticalCenter: parent.verticalCenter
                                width: Metrics.space1
                                height: width
                                radius: width / 2
                                color: dateChoice.focusFill ? dateChoice.labelInk : Theme.tokens.textMuted
                            }
                        }
                        Repeater {
                            model: day.rows.slice(0, day.shown)
                            delegate: CalendarChoice {
                                id: eventChoice
                                required property var modelData
                                width: day.width - 2 * page.rowInset
                                height: page.eventHeight
                                objectName: "calendar-month-event"
                                filledFocus: true
                                leading: true
                                small: true
                                inset: Metrics.space3
                                text: modelData.title
                                accessibleName: page.calendar.eventTime(modelData) + " · " + text
                                rest: page.calendar.isSelected(modelData) ? Theme.tokens.surfaceOverlay : Theme.tokens.surfaceRaised
                                onClicked: page.calendar.pickEvent(modelData, day.modelData)
                                Rectangle {
                                    anchors.left: parent.left
                                    anchors.leftMargin: Metrics.space1
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: Metrics.space1
                                    height: width
                                    radius: width / 2
                                    color: eventChoice.focusFill ? eventChoice.labelInk : page.calendar.marker(eventChoice.modelData, eventChoice.rest)
                                }
                            }
                        }
                        CalendarChoice {
                            width: parent.width
                            height: page.eventHeight
                            objectName: "calendar-month-more-" + day.key
                            visible: day.slots > 0 && day.rows.length > day.shown
                            leading: true
                            small: true
                            filledFocus: true
                            ink: Theme.tokens.textMuted
                            text: width >= 88 ? accessibleName : page.calendar.tr("+{count}", {count: Math.max(0, day.rows.length - day.shown)})
                            accessibleName: page.calendar.tr("+{count} more", {count: Math.max(0, day.rows.length - day.shown)})
                            onClicked: page.calendar.showDayAgenda(day.modelData, visualFocus)
                        }
                    }
                }
            }
        }
    }
}
