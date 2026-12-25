pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls.Basic
import "../../components"
import "../../theme"
import "../../logic/organizer.mjs" as Org
import "../../logic/calendar-workspace.mjs" as Dates

Rectangle {
    id: inspector
    required property var calendar
    readonly property var entry: calendar.selectedEvent
    color: Theme.tokens.surfaceRaised
    MouseArea { anchors.fill: parent }
    readonly property var clashes: {
        if (!entry || entry.allDay) return [];
        const start = Dates.dateOf(entry), end = Dates.dateOf(entry, true);
        return (calendar.visibleEvents || []).filter(e => !e.allDay && !calendar.isSelected(e) &&
            Dates.dateOf(e) < end && Dates.dateOf(e, true) > start);
    }
    function resumeEditor() {
        const editorItem = inspectorView.item as CalendarEditor;
        if (editorItem) editorItem.restoreEditorFocus();
    }
    function repeatLabel(value) {
        return value === "daily" ? calendar.tr("Every day") : value === "weekly" ? calendar.tr("Every week")
            : value === "monthly" ? calendar.tr("Every month") : "";
    }
    function dateLabel() {
        if (!entry) return "";
        const start = Dates.dateOf(entry), end = Dates.dateOf(entry, true);
        if (!start || !end) return "";
        const inclusiveEnd = entry.allDay ? Dates.plusDays(end, -1) : end;
        return calendar.dateLabel(start, "ddd, d MMM yyyy") + (Org.dayKey(start) === Org.dayKey(inclusiveEnd) ? ""
            : " – " + calendar.dateLabel(inclusiveEnd, "ddd, d MMM yyyy"));
    }
    ColumnLayout {
        anchors.fill: parent; anchors.margins: Metrics.space4; spacing: Metrics.space3
        RowLayout {
            Layout.fillWidth: true
            PentadText {
                Layout.fillWidth: true; role: "caption"; color: Theme.tokens.textMuted
                text: inspector.calendar.editing ? inspector.calendar.tr("On this device") : inspector.calendar.tr("Event")
            }
            PentadButton {
                objectName: "calendar-app-inspector-close"; iconSource: Qt.resolvedUrl("../../assets/icons/material/close-symbolic.svg")
                controlHeight: Metrics.controlSmall; accessibleName: inspector.calendar.tr(inspector.calendar.editing ? "Close editor" : "Close details")
                requestedEnabled: !inspector.calendar.pendingRequest; onClicked: inspector.calendar.closeDetails()
            }
        }
        ColumnLayout {
            id: discardPrompt
            visible: inspector.calendar.confirmDiscard
            Layout.fillWidth: true
            spacing: Metrics.space2
            onVisibleChanged: if (visible) Qt.callLater(function() { keep.forceActiveFocus(Qt.TabFocusReason); });
            PentadText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                font.weight: Font.DemiBold
                text: inspector.calendar.tr("Discard changes?")
            }
            Flow {
                Layout.fillWidth: true
                spacing: Metrics.space1
                PentadButton {
                    id: keep
                    objectName: "calendar-editor-keep-draft"
                    text: inspector.calendar.tr("Keep editing")
                    onClicked: inspector.calendar.keepEditing()
                }
                PentadButton {
                    objectName: "calendar-editor-discard-draft"
                    text: inspector.calendar.tr("Discard")
                    variant: "danger"
                    onClicked: inspector.calendar.discardDraft()
                }
            }
        }
        Connections {
            target: inspector.calendar
            function onConfirmDiscardChanged() {
                if (!inspector.calendar.confirmDiscard && inspector.calendar.editing)
                    Qt.callLater(function() { inspector.resumeEditor(); });
            }
        }
        Loader {
            id: inspectorView
            Layout.fillWidth: true; Layout.fillHeight: true; Layout.minimumHeight: 0
            active: inspector.visible
            enabled: !inspector.calendar.confirmDiscard
            sourceComponent: inspector.calendar.editing ? editor : detail
            Component { id: editor; CalendarEditor { calendar: inspector.calendar } }
            Component {
                id: detail
                PentadScrollView {
                    contentWidth: availableWidth
                    Column {
                        width: parent.width; spacing: Metrics.space3
                        Row {
                            spacing: Metrics.space2
                            Rectangle {
                                width: Metrics.space2; height: width; radius: width / 2; anchors.verticalCenter: parent.verticalCenter
                                color: inspector.entry ? inspector.calendar.hue(inspector.entry) : Theme.tokens.accent
                            }
                            PentadText {
                                role: "caption"; color: Theme.tokens.textMuted; width: Math.max(0, inspector.width - 56)
                                text: inspector.entry ? inspector.calendar.sourceName(inspector.entry.sourceId) : ""
                            }
                        }
                        PentadText {
                            objectName: "calendar-app-event-title"; width: parent.width; role: "title"; font.weight: Font.DemiBold
                            text: inspector.entry ? inspector.entry.title : ""; wrapMode: Text.Wrap
                        }
                        Column {
                            width: parent.width; spacing: Metrics.space1
                            PentadText { width: parent.width; text: inspector.dateLabel() }
                            PentadText { width: parent.width; role: "caption"; color: Theme.tokens.textMuted; text: inspector.entry ? inspector.calendar.eventTime(inspector.entry) : "" }
                        }
                        PentadText {
                            width: parent.width; visible: text !== ""; role: "caption"; color: Theme.tokens.textMuted
                            text: inspector.entry ? inspector.repeatLabel(inspector.entry.repeat) : ""
                        }
                        PentadText {
                            width: parent.width; visible: text !== ""; role: "caption"; color: Theme.tokens.textMuted
                            text: inspector.entry && inspector.entry.reminderMinutes != null ? inspector.entry.reminderMinutes === 0
                                ? inspector.calendar.tr("Reminder at start") : inspector.calendar.tr("Reminder: {minutes} min before", {minutes: inspector.entry.reminderMinutes}) : ""
                        }
                        PentadText {
                            width: parent.width; visible: text !== ""; role: "caption"
                            text: inspector.entry && inspector.entry.location || ""; wrapMode: Text.Wrap
                        }
                        PentadText {
                            width: parent.width; visible: text !== ""
                            text: inspector.entry && (inspector.entry.note || inspector.entry.description) || ""; wrapMode: Text.Wrap
                        }
                        Repeater {
                            model: inspector.clashes
                            delegate: CalendarChoice {
                                required property var modelData
                                width: parent.width; height: Metrics.controlLarge
                                text: inspector.calendar.tr("Overlaps: {event}", {event: modelData.title})
                                accessibleName: text + " · " + inspector.calendar.eventTime(modelData)
                                rest: Theme.tokens.surfaceOverlay; leading: true; small: true
                                onClicked: inspector.calendar.pickEvent(modelData, Dates.dateOf(modelData))
                            }
                        }
                        PentadText {
                            width: parent.width; visible: !!inspector.entry && !inspector.calendar.localRecord()
                            role: "caption"; color: Theme.tokens.textMuted
                            text: inspector.calendar.tr("Read-only calendar")
                        }
                        Column {
                            width: parent.width; spacing: Metrics.space2
                            visible: !!inspector.calendar.localRecord()
                            Row {
                                width: parent.width; spacing: Metrics.space2; visible: !inspector.calendar.confirmDelete
                                PentadButton {
                                    objectName: "calendar-app-edit"
                                    text: inspector.calendar.tr("Edit")
                                    leadingIcon: Qt.resolvedUrl("../../assets/icons/material/controls/edit-symbolic.svg")
                                    restFill: Theme.tokens.surfaceOverlay
                                    requestedEnabled: inspector.calendar.organizer.localEventWritable && !inspector.calendar.pendingRequest
                                    onClicked: inspector.calendar.editEvent()
                                }
                                PentadButton {
                                    objectName: "calendar-app-delete"; text: inspector.calendar.tr("Delete"); variant: "quiet"
                                    requestedEnabled: inspector.calendar.organizer.localEventWritable && !inspector.calendar.pendingRequest
                                    onClicked: inspector.calendar.askRemove()
                                }
                            }
                            PentadText {
                                width: parent.width; visible: inspector.calendar.confirmDelete; wrapMode: Text.Wrap
                                text: inspector.entry && inspector.entry.repeat && inspector.entry.repeat !== "none"
                                    ? inspector.calendar.tr("Delete all occurrences of this event?") : inspector.calendar.tr("Delete this event?")
                            }
                            Flow {
                                width: parent.width; spacing: Metrics.space1; visible: inspector.calendar.confirmDelete
                                PentadButton {
                                    text: inspector.calendar.tr("Cancel"); variant: "quiet"
                                    requestedEnabled: !inspector.calendar.pendingRequest
                                    onClicked: { inspector.calendar.confirmDelete = false; inspector.calendar.notice = ""; }
                                }
                                PentadButton {
                                    objectName: "calendar-app-confirm-delete"; text: inspector.calendar.tr("Delete"); variant: "danger"
                                    pending: !!inspector.calendar.pendingRequest
                                    onClicked: inspector.calendar.removeEvent()
                                }
                            }
                        }
                        PentadText {
                            visible: text !== ""; text: inspector.calendar.notice; width: parent.width; role: "caption"; color: Theme.tokens.error
                        }
                    }
                }
            }
        }
    }
}
