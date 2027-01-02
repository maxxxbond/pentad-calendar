pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import "../../components"
import "../../theme"
import "../../logic/calendar-workspace.mjs" as Dates

ColumnLayout {
    id: formPane
    spacing: Metrics.space2
    required property var calendar
    readonly property var initial: calendar.draft || ({})
    property var retainedReminder: null
    property string enteredStartInstant: initial.originalStart || ""
    property string enteredEndInstant: initial.originalEnd || ""
    readonly property var latest: calendar.conflictReview ? calendar.conflictReview.record : null
    readonly property var latestDraft: latest ? Dates.draftFrom(calendar.shownDate, latest) : null
    readonly property var comparison: latestDraft ? Dates.rebaseDraft(initial, entered, latestDraft, true) : null
    readonly property var repetitions: ["none", "daily", "weekly", "monthly"]
    readonly property var reminders: {
        const list = [null, 0, 5, 15, 30, 60, 1440];
        for (const reminder of [initial.reminderMinutes, retainedReminder])
            if (reminder != null && !list.includes(reminder)) list.push(reminder);
        return list;
    }
    property string validation: ""
    property string validationField: ""
    property string lastInput: "title"
    // The last complete start, so the end can follow it while a new one is typed.
    property var settledStart: ({startDay: initial.startDay || "", startTime: initial.startTime || "00:00"})
    function startEdited(field) {
        clearError(field);
        const next = {startDay: startDay.text, startTime: startTime.text || "00:00", endDay: endDay.text, endTime: endTime.text || "00:00"};
        if (!Dates.startComplete(next)) return;
        const end = Dates.endAfterStartMove(settledStart, next);
        settledStart = {startDay: next.startDay, startTime: next.startTime};
        if (!end) return;
        endDay.text = end.endDay;
        if (endTime.text) endTime.text = end.endTime;
        clearError("endDay");
        clearError("endTime");
    }
    readonly property var entered: Object.assign({}, initial, {title:titleField.text, allDay:allDay.checked,
        startDay:startDay.text, endDay:endDay.text, startTime:startTime.text, endTime:endTime.text,
        originalStart:enteredStartInstant, originalEnd:enteredEndInstant,
        repeat:repetitions[repeatField.currentIndex], reminderMinutes:reminders[reminderField.currentIndex], note:notes.text})
    readonly property bool dirty: Dates.draftChanged(initial, entered)
    onDirtyChanged: if (calendar.editing) calendar.draftDirty = dirty
    function controlFor(field) {
        switch (field) {
        case "startDay": return startDay;
        case "startTime": return startTime;
        case "endDay": return endDay;
        case "endTime": return endTime;
        case "note": return notes.editor;
        default: return titleField;
        }
    }
    function restoreEditorFocus() {
        const input = controlFor(lastInput);
        if (input.visible) input.forceActiveFocus(Qt.ShortcutFocusReason);
        else titleField.forceActiveFocus(Qt.ShortcutFocusReason);
    }
    function errorFor(field) { return validationField === field ? validation : ""; }
    function clearError(field) {
        if (validationField === field) { validationField = ""; validation = ""; }
    }
    function submitForm() {
        const result = Dates.inputFrom(entered);
        validationField = result.field || (!result.error && entered.note.trim().length > 2048 ? "note" : "");
        validation = result.error === "title" ? calendar.tr("Enter an event title.")
            : result.field === "startDay" ? calendar.tr("Enter a valid start date (YYYY-MM-DD).")
            : result.field === "startTime" ? calendar.tr("Enter a valid local start time (HH:MM).")
            : result.field === "endDay" ? calendar.tr("Enter a valid end date (YYYY-MM-DD).")
            : result.field === "endTime" ? calendar.tr("Enter a valid local end time (HH:MM).")
            : result.error === "order" ? calendar.tr("The event must end after it starts.")
            : validationField === "note" ? calendar.tr("Keep notes under 2,049 characters.") : "";
        if (validationField) {
            const field = controlFor(validationField);
            field.forceActiveFocus(Qt.ShortcutFocusReason);
            Qt.callLater(function() {
                const scroll = bodyScroll.contentItem;
                if (!scroll || !scroll.contentItem || !field.activeFocus) return;
                const y = field.mapToItem(scroll.contentItem, 0, 0).y;
                if (y < scroll.contentY || y + field.height > scroll.contentY + scroll.height)
                    scroll.contentY = Math.max(0, Math.min(y - Metrics.space1, scroll.contentHeight - scroll.height));
            });
        }
        if (!validation && result.value) calendar.submit(result.value);
    }
    function applyResolution(keepMine) {
        const next = calendar.resolveConflict(entered, keepMine);
        if (!next) return;
        retainedReminder = next.reminderMinutes;
        enteredStartInstant = next.originalStart || "";
        enteredEndInstant = next.originalEnd || "";
        titleField.text = next.title;
        allDay.checked = next.allDay;
        startDay.text = next.startDay;
        startTime.text = next.startTime;
        settledStart = {startDay: next.startDay, startTime: next.startTime || "00:00"};
        endDay.text = next.endDay;
        endTime.text = next.endTime;
        repeatField.currentIndex = Math.max(0, repetitions.indexOf(next.repeat));
        reminderField.currentIndex = Math.max(0, reminders.indexOf(next.reminderMinutes));
        notes.text = next.note;
        validation = "";
        validationField = "";
        restoreEditorFocus();
    }
    function latestText(key) {
        if (!latestDraft || !latest) return "";
        switch (key) {
        case "title": return calendar.tr("Title: {value}", {value: latestDraft.title});
        case "schedule":
            return calendar.tr("When: {value}", {value: latestDraft.startDay + " · " + calendar.eventTime(latest)});
        case "repeat": return calendar.tr("Repeat: {value}", {value: repeatField.textAt(repetitions.indexOf(latestDraft.repeat))});
        case "reminder":
            return calendar.tr("Reminder: {value}", {value: latestDraft.reminderMinutes === null ? calendar.tr("None")
                : latestDraft.reminderMinutes === 0 ? calendar.tr("At start")
                : calendar.tr("{minutes} min before", {minutes:latestDraft.reminderMinutes})});
        default: return calendar.tr("Notes: {value}", {value: latestDraft.note || calendar.tr("None")});
        }
    }
    Connections {
        target: formPane.calendar
        function onConflictReviewChanged() {
            if (formPane.calendar.conflictReview) Qt.callLater(function() {
                const scroll = bodyScroll.contentItem;
                if (scroll) scroll.contentY = 0;
                if (keepMine.visible) keepMine.forceActiveFocus(Qt.ShortcutFocusReason);
            });
        }
    }
    Component.onCompleted: Qt.callLater(function() {
        calendar.draftDirty = dirty;
        restoreEditorFocus();
    })
    component FieldError: PentadText {
        Layout.fillWidth: true
        visible: text !== ""
        role: "caption"
        wrapMode: Text.Wrap
        color: Theme.tokens.error
    }
    // The form scrolls independently; Save and Cancel stay in view at the
    // smallest supported window size, including while editing long notes.
    PentadScrollView {
        id: bodyScroll
        Layout.fillWidth: true
        Layout.fillHeight: true
        Layout.minimumHeight: 0
        contentWidth: availableWidth
        ColumnLayout {
            width: bodyScroll.availableWidth
            spacing: Metrics.space2
            enabled: !formPane.calendar.pendingRequest
            PentadText {
                Layout.fillWidth: true; role: "title"; font.weight: Font.DemiBold
                text: formPane.initial.uid ? formPane.calendar.tr("Edit event") : formPane.calendar.tr("New event")
            }
            ColumnLayout {
                visible: !!formPane.calendar.conflictReview
                Layout.fillWidth: true
                spacing: Metrics.space1
                PentadText {
                    objectName: "calendar-editor-conflict"
                    Layout.fillWidth: true
                    font.weight: Font.DemiBold
                    wrapMode: Text.Wrap
                    text: !formPane.latest ? formPane.calendar.tr("The original event was removed. Your draft is still open.")
                        : formPane.calendar.conflictReview && formPane.calendar.conflictReview.reviewAgain
                            ? formPane.calendar.tr("The event changed again. Review the latest values.")
                            : formPane.calendar.tr("This event changed elsewhere.")
                }
                Repeater {
                    model: formPane.comparison ? formPane.comparison.changedElsewhere : []
                    delegate: PentadText {
                        required property string modelData
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        role: "caption"
                        color: Theme.tokens.textMuted
                        text: formPane.latestText(modelData)
                    }
                }
                PentadText {
                    Layout.fillWidth: true
                    visible: !!formPane.latest
                    role: "caption"
                    wrapMode: Text.Wrap
                    text: formPane.calendar.tr("Changes to other fields will be kept. Review the draft, then save.")
                }
                Flow {
                    Layout.fillWidth: true
                    visible: !!formPane.latest
                    spacing: Metrics.space1
                    PentadButton {
                        id: keepMine
                        objectName: "calendar-editor-rebase-mine"
                        text: formPane.calendar.tr("Keep my edits")
                        onClicked: formPane.applyResolution(true)
                    }
                    PentadButton {
                        objectName: "calendar-editor-rebase-latest"
                        visible: !!formPane.comparison && formPane.comparison.conflicts.length > 0
                        variant: "quiet"
                        text: formPane.calendar.tr("Use latest where both changed")
                        onClicked: formPane.applyResolution(false)
                    }
                }
            }
            PentadText {
                visible: !!formPane.initial.uid && formPane.initial.repeat !== "none"; Layout.fillWidth: true
                role: "caption"; color: Theme.tokens.textMuted
                text: formPane.calendar.tr("Changes apply to the entire series.")
            }
            PentadTextField {
                id: titleField; objectName: "calendar-editor-title"
                error: formPane.validationField === "title"
                Accessible.description: formPane.errorFor("title")
                onActiveFocusChanged: if (activeFocus) formPane.lastInput = "title"
                onTextEdited: formPane.clearError("title")
                Layout.fillWidth: true; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                text: formPane.initial.title || ""; placeholderText: formPane.calendar.tr("Event title"); maximumLength: 200
            }
            FieldError { text: formPane.errorFor("title") }
            RowLayout {
                Layout.fillWidth: true
                PentadText { Layout.fillWidth: true; text: formPane.calendar.tr("All day") }
                PentadToggle { id: allDay; objectName: "calendar-editor-all-day"; accessibleName: formPane.calendar.tr("All day"); checked: !!formPane.initial.allDay }
            }
            PentadText { text: formPane.calendar.tr("Starts"); role: "caption"; color: Theme.tokens.textMuted }
            RowLayout {
                Layout.fillWidth: true; spacing: Metrics.space1
                PentadTextField {
                    id: startDay; objectName: "calendar-editor-start-date"
                    error: formPane.validationField === "startDay"
                    Accessible.description: formPane.errorFor("startDay")
                    onActiveFocusChanged: if (activeFocus) formPane.lastInput = "startDay"
                    onTextEdited: formPane.startEdited("startDay")
                    Layout.fillWidth: true; Layout.minimumWidth: 0; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                    text: formPane.initial.startDay || ""; placeholderText: "YYYY-MM-DD"; accessibleName: formPane.calendar.tr("Start date, YYYY-MM-DD")
                }
                PentadTextField {
                    id: startTime; objectName: "calendar-editor-start-time"; visible: !allDay.checked
                    error: formPane.validationField === "startTime"
                    Accessible.description: formPane.errorFor("startTime")
                    onActiveFocusChanged: if (activeFocus) formPane.lastInput = "startTime"
                    onTextEdited: formPane.startEdited("startTime")
                    Layout.preferredWidth: 68; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                    text: formPane.initial.startTime || ""; placeholderText: "HH:MM"; accessibleName: formPane.calendar.tr("Start time, HH:MM")
                }
            }
            FieldError { text: formPane.errorFor("startDay") || formPane.errorFor("startTime") }
            PentadText { text: allDay.checked ? formPane.calendar.tr("Last day") : formPane.calendar.tr("Ends"); role: "caption"; color: Theme.tokens.textMuted }
            RowLayout {
                Layout.fillWidth: true; spacing: Metrics.space1
                PentadTextField {
                    id: endDay; objectName: "calendar-editor-end-date"
                    error: formPane.validationField === "endDay"
                    Accessible.description: formPane.errorFor("endDay")
                    onActiveFocusChanged: if (activeFocus) formPane.lastInput = "endDay"
                    onTextEdited: formPane.clearError("endDay")
                    Layout.fillWidth: true; Layout.minimumWidth: 0; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                    text: formPane.initial.endDay || ""; placeholderText: "YYYY-MM-DD"; accessibleName: formPane.calendar.tr("End date, YYYY-MM-DD")
                }
                PentadTextField {
                    id: endTime; objectName: "calendar-editor-end-time"; visible: !allDay.checked
                    error: formPane.validationField === "endTime"
                    Accessible.description: formPane.errorFor("endTime")
                    onActiveFocusChanged: if (activeFocus) formPane.lastInput = "endTime"
                    onTextEdited: formPane.clearError("endTime")
                    Layout.preferredWidth: 68; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                    text: formPane.initial.endTime || ""; placeholderText: "HH:MM"; accessibleName: formPane.calendar.tr("End time, HH:MM")
                }
            }
            FieldError { text: formPane.errorFor("endDay") || formPane.errorFor("endTime") }
            PentadText { text: formPane.calendar.tr("Repeat"); role: "caption"; color: Theme.tokens.textMuted }
            PentadComboBox {
                id: repeatField; objectName: "calendar-editor-repeat"
                Layout.fillWidth: true; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                accessibleName: formPane.calendar.tr("Repeat")
                model: [formPane.calendar.tr("Does not repeat"), formPane.calendar.tr("Every day"), formPane.calendar.tr("Every week"), formPane.calendar.tr("Every month")]
                currentIndex: Math.max(0, formPane.repetitions.indexOf(formPane.initial.repeat))
            }
            PentadText { text: formPane.calendar.tr("Reminder"); role: "caption"; color: Theme.tokens.textMuted }
            PentadComboBox {
                id: reminderField; objectName: "calendar-editor-reminder"
                Layout.fillWidth: true; implicitHeight: Metrics.controlMedium; fill: Theme.tokens.surfaceOverlay
                accessibleName: formPane.calendar.tr("Reminder")
                model: formPane.reminders.map(n => n === null ? formPane.calendar.tr("None") : n === 0 ? formPane.calendar.tr("At start")
                    : n === 1440 ? formPane.calendar.tr("1 day before") : formPane.calendar.tr("{minutes} min before", {minutes:n}))
                currentIndex: Math.max(0, formPane.reminders.indexOf(formPane.initial.reminderMinutes))
            }
            PentadTextArea {
                id: notes; objectName: "calendar-editor-note"; Layout.fillWidth: true; maximumHeight: 84; fill: Theme.tokens.surfaceOverlay
                text: formPane.initial.note || ""; placeholderText: formPane.calendar.tr("Notes")
                error: formPane.validationField === "note"
                onTextChanged: formPane.clearError("note")
            }
            FieldError { text: formPane.errorFor("note") }
        }
    }
    FieldError { text: formPane.validationField === "" && formPane.validation ? formPane.validation : formPane.calendar.notice }
    Flow {
        Layout.fillWidth: true; spacing: Metrics.space2
        enabled: !formPane.calendar.pendingRequest
        PentadButton { text: formPane.calendar.tr("Cancel"); variant: "quiet"; onClicked: formPane.calendar.closeDetails() }
        PentadButton {
            objectName: "calendar-editor-save"; text: formPane.calendar.tr("Save"); variant: "primary"
            pending: !!formPane.calendar.pendingRequest
            requestedEnabled: formPane.calendar.organizer.localEventWritable
            onClicked: formPane.submitForm()
        }
    }
}
