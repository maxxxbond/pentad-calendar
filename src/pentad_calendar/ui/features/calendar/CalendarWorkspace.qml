pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls.Basic
import "../../components"
import "../../theme"
import "../../logic/organizer.mjs" as Org
import "../../logic/calendar-workspace.mjs" as Dates
import "../../logic/theme.mjs" as Palette

FocusScope {
    id: root
    objectName: "calendar-workspace"
    required property var organizer
    required property var locale
    required property date today
    required property var translate
    signal openSourceRequested()
    signal focusRequested()
    property string focusLabel: "Focus"
    property date shownDate: new Date(today.getFullYear(), today.getMonth(), today.getDate())
    property string viewMode: "week"
    property var selectedEvent: null
    property var draft: null
    property var conflictReview: null
    property bool draftDirty: false
    property bool confirmDiscard: false
    property bool discardClosesWindow: false
    property string editingSignature: ""
    property string deletingSignature: ""
    property var hiddenSources: []
    property string query: ""
    property string agendaDayKey: ""
    property bool agendaKeyboardFocus: false
    property string agendaAnchor: ""
    property bool filtersOpen: false
    property bool confirmDelete: false
    property string pendingRequest: ""
    property bool pendingRemoval: false
    property bool queuedRoute: false
    property string notice: ""
    readonly property bool editing: draft !== null
    readonly property bool detailsOpen: editing || selectedEvent !== null
    readonly property var composition: Dates.plannerLayout(width, detailsOpen)
    readonly property bool hasSidebar: composition.hasSidebar
    readonly property bool overlayDetails: composition.overlayDetails
    readonly property bool hasFilters: !overlayDetails || !detailsOpen
    readonly property bool searching: query.trim().length > 0
    readonly property string effectiveMode: searching ? "agenda" : viewMode
    readonly property var sourceList: Dates.sources(organizer.calendarSources, organizer.events, tr("On this device"))
    readonly property var visibleEvents: Dates.filtered(organizer.events, hiddenSources, query)
    readonly property var week: Dates.weekDates(shownDate, organizer.firstDayOfWeek)
    readonly property var month: Org.monthDates(shownDate, organizer.firstDayOfWeek)
    readonly property string shownKey: Org.dayKey(shownDate)
    readonly property string todayKey: Org.dayKey(today)
    function tr(label, params) { return translate(label, params || {}); }
    function sourceName(id) {
        const source = sourceList.find(s => s.id === id);
        return source ? source.label : (id || "");
    }
    function hue(event) { return Org.eventColor(event && event.color) || Theme.tokens.accent; }
    function eventCount(count) {
        return tr(count === 1 ? "{count} event" : "{count} events", {count});
    }
    function marker(event, background) {
        // Only a presentation colour: keep the actual subscription colour and its data unchanged.
        const source = hue(event);
        const fill = String(background);
        if (!Palette.isHexColor(source) || !Palette.isHexColor(fill)) return Theme.tokens.textMuted;
        // A two-pixel rail can lose contrast to fractional-pixel coverage.
        const level = Palette.contrastLevels.content;
        return Theme.config.appearance === "light"
            ? Palette.deepenedOn(source, fill, level) : Palette.raisedOn(source, [fill], level);
    }
    function dateLabel(date, format) { return date.toLocaleDateString(locale, format); }
    function clock(date) { return date.toLocaleTimeString(locale, "HH:mm"); }
    function minuteLabel(minute) {
        return minute === 1440 ? "24:00" : clock(new Date(2000, 0, 15, 0, minute));
    }
    function eventClock(date) {
        const offset = Dates.foldOffset(date);
        return clock(date) + (offset === null ? "" : " UTC" + Dates.offsetLabel(offset));
    }
    function dayClock(date, day, end) {
        if (Org.dayKey(date) !== Org.dayKey(day)) return end ? "24:00" : "00:00";
        return eventClock(date);
    }
    function eventTime(event) {
        if (event.allDay) return tr("All day");
        const start = Dates.dateOf(event), end = Dates.dateOf(event, true);
        return start && end ? eventClock(start) + " – " + (Org.dayKey(start) === Org.dayKey(end) ? "" : dateLabel(end, "d MMM") + " ") + eventClock(end) : "";
    }
    function titleForDate() {
        if (effectiveMode !== "week") return dateLabel(shownDate, "MMMM yyyy");
        const a = week[0], b = week[6], diffYear = a.getFullYear() !== b.getFullYear();
        return dateLabel(a, diffYear ? "d MMM yyyy" : a.getMonth() === b.getMonth() ? "d" : "d MMM") + " – " + dateLabel(b, "d MMM yyyy");
    }
    function navigate(date, clear) {
        if (!date || isNaN(date.getTime())) return;
        shownDate = date;
        agendaDayKey = "";
        agendaAnchor = "";
        agendaKeyboardFocus = false;
        const key = Org.dayKey(date);
        // Keep the compact panel's month and selected-day preview in agreement.
        if (organizer.selectedDayKey !== key || organizer.monthKey !== key.slice(0, 7))
            organizer.setSelectedDay(key);
        if (clear !== false) { selectedEvent = null; confirmDelete = false; notice = ""; }
    }
    function step(direction) { navigate(effectiveMode === "week" ? Dates.plusDays(shownDate, direction * 7) : Dates.plusMonths(shownDate, direction)); }
    function pickDay(date) { navigate(date); if (!hasSidebar) filtersOpen = false; }
    function showDayAgenda(date, keyboard, firstEvent) {
        navigate(date);
        agendaDayKey = Org.dayKey(date);
        filtersOpen = false;
        agendaAnchor = Dates.identity(firstEvent);
        agendaKeyboardFocus = keyboard === true && Org.eventsForDay(visibleEvents, date).length > 0;
        viewMode = "agenda";
    }
    function changeMode(value) { viewMode = value; agendaDayKey = ""; agendaAnchor = ""; agendaKeyboardFocus = false; }
    function pickEvent(event, date) {
        if (editing || pendingRequest) return;
        if (date && Org.dayKey(date) !== shownKey) navigate(date, false);
        selectedEvent = event;
        filtersOpen = false;
        confirmDelete = false;
        notice = "";
    }
    function isSelected(event) { return !!selectedEvent && Dates.identity(event) === Dates.identity(selectedEvent); }
    function route() {
        if (editing || pendingRequest) { queuedRoute = true; return; }
        queuedRoute = false;
        const date = Org.parseDayKey(organizer.calendarAppDay);
        navigate(date || today);
        if (organizer.calendarAppDayAgenda) {
            hiddenSources = [];
            showDayAgenda(date || today);
        }
        selectedEvent = organizer.calendarAppEvent || null;
        filtersOpen = false;
        query = "";
        if (selectedEvent) hiddenSources = hiddenSources.filter(id => id !== selectedEvent.sourceId);
    }
    function newEvent() {
        if (pendingRequest || editing || !organizer.localEventWritable) return;
        filtersOpen = false; selectedEvent = null; notice = ""; confirmDelete = false;
        draftDirty = false; confirmDiscard = false; conflictReview = null;
        draft = Dates.draftFrom(shownDate, null);
    }
    function localRecord() {
        return selectedEvent && selectedEvent.editable === true && selectedEvent.sourceId === "pentad-local"
            ? (organizer.document.localEvents || []).find(e => e.uid === selectedEvent.localUid) || null : null;
    }
    function recordSignature(item) {
        return item ? JSON.stringify([item.uid,item.title,item.start,item.end,item.allDay,item.note || "",
            item.repeat || "none",item.reminderMinutes == null ? null : item.reminderMinutes]) : "";
    }
    function editEvent() {
        const item = localRecord();
        if (!item || pendingRequest || !organizer.localEventWritable) return;
        notice = ""; confirmDelete = false; draftDirty = false; confirmDiscard = false; conflictReview = null;
        editingSignature = recordSignature(item); draft = Dates.draftFrom(shownDate, item);
    }
    function allowWindowClose() {
        if (pendingRequest) return false;
        if (!editing || !draftDirty) return true;
        discardClosesWindow = true;
        confirmDiscard = true;
        return false;
    }
    function keepEditing() { discardClosesWindow = false; confirmDiscard = false; }
    function discardDraft() {
        if (!editing || !confirmDiscard || pendingRequest) return;
        if (discardClosesWindow) {
            draft = null;
            draftDirty = false;
            discardClosesWindow = false;
            confirmDiscard = false;
            conflictReview = null;
            organizer.closeCalendarApp();
        } else finishCloseDetails();
    }
    function closeDetails() {
        if (pendingRequest) return;
        if (confirmDiscard) { keepEditing(); return; }
        if (editing && draftDirty) { confirmDiscard = true; return; }
        finishCloseDetails();
    }
    function finishCloseDetails() {
        if (editing) {
            draft = null;
            if (selectedEvent && selectedEvent.editable)
                selectedEvent = Dates.refreshedOccurrence(organizer.events, selectedEvent);
        } else selectedEvent = null;
        draftDirty = false; confirmDiscard = false; conflictReview = null;
        notice = ""; confirmDelete = false;
        if (queuedRoute) route();
        else root.forceActiveFocus();
    }
    function beginConflict(reviewAgain) {
        const latest = localRecord();
        conflictReview = {
            record: latest, signature: recordSignature(latest), reviewAgain: reviewAgain === true
        };
        notice = "";
    }
    function resolveConflict(entered, keepMine) {
        if (!conflictReview || !editing || pendingRequest || !conflictReview.record) return null;
        const latest = localRecord();
        const signature = recordSignature(latest);
        if (!latest || signature !== conflictReview.signature) {
            beginConflict(true);
            return null;
        }
        const baseline = Dates.draftFrom(shownDate, latest);
        const next = Dates.rebaseDraft(draft, entered, baseline, keepMine).draft;
        editingSignature = signature;
        draft = baseline;
        conflictReview = null;
        notice = "";
        return next;
    }
    function submit(input) {
        if (pendingRequest) return;
        if (draft && draft.uid && recordSignature(localRecord()) !== editingSignature) {
            beginConflict(false);
            return;
        }
        notice = ""; pendingRemoval = false;
        pendingRequest = organizer.saveLocalEvent(input);
    }
    function askRemove() {
        const record = localRecord();
        if (!record || pendingRequest || !organizer.localEventWritable) return;
        deletingSignature = recordSignature(record);
        confirmDelete = true; notice = "";
    }
    function removeEvent() {
        const record = localRecord();
        if (pendingRequest || !record || !organizer.localEventWritable || !confirmDelete) return;
        if (deletingSignature !== recordSignature(record)) {
            confirmDelete = false; notice = tr("This event changed elsewhere. Review it before deleting.");
            return;
        }
        notice = ""; pendingRemoval = true;
        pendingRequest = organizer.removeLocalEvent(record.uid);
    }
    function finish(id, result) {
        if (!pendingRequest || id !== pendingRequest) return;
        pendingRequest = "";
        if (!result || !result.ok) {
            notice = result && (result.reason === "conflict" || result.reason === "organizer-conflict")
                ? tr("The calendar changed elsewhere. Your edits have not been saved.")
                : tr("Could not save this change. Your edits are still here.");
            return;
        }
        const old = draft, removed = pendingRemoval;
        pendingRemoval = false; confirmDelete = false; draft = null; draftDirty = false; confirmDiscard = false; conflictReview = null; selectedEvent = null; notice = "";
        if (queuedRoute) { route(); return; }
        if (!removed && old) {
            const record = (organizer.document.localEvents || []).find(e => e.uid === result.uid);
            if (record) {
                // Keep the occurrence the user edited, not the series' first date months ago.
                // A rescheduled repeat may move to another weekday within this visible range.
                const nearby = old.uid ? (organizer.events || []).filter(e => e.localUid === record.uid)
                    .sort((a,b) => Math.abs(Dates.dateOf(a) - shownDate) - Math.abs(Dates.dateOf(b) - shownDate))[0] : null;
                const next = Dates.dateOf(nearby || record);
                if (next) navigate(next, false);
                selectedEvent = nearby || (organizer.events || []).find(e => e.localUid === record.uid && Dates.dateOf(e) && Org.dayKey(Dates.dateOf(e)) === shownKey)
                    || Object.assign({}, record, { sourceId: "pentad-local", localUid: record.uid, editable: true });
            }
        }
        root.forceActiveFocus();
    }
    function toggleSource(id) {
        hiddenSources = hiddenSources.includes(id) ? hiddenSources.filter(s => s !== id) : hiddenSources.concat([id]);
        if (selectedEvent && hiddenSources.includes(selectedEvent.sourceId)) { selectedEvent = null; confirmDelete = false; }
    }
    function focusSearch() {
        if (editing || pendingRequest) return;
        if (!hasSidebar) { selectedEvent = null; filtersOpen = true; }
        Qt.callLater(function() { sidebar.focusSearch(); });
    }
    Component.onCompleted: route()
    Connections {
        target: root.organizer
        function onCalendarAppRouteRequested() { root.route(); }
        function onCommandFinished(requestId, result) { root.finish(requestId, result); }
        function onEventsChanged() {
            if (!root.selectedEvent || root.editing || root.pendingRequest) return;
            root.selectedEvent = Dates.refreshedOccurrence(root.organizer.events, root.selectedEvent);
            if (!root.selectedEvent) { root.confirmDelete = false; root.notice = ""; }
        }
    }
    // Key handling belongs to this focus scope, never to the shell's other windows.
    // Children get first refusal (typing and an open combo box keep their normal semantics).
    Keys.priority: Keys.AfterItem
    Keys.onPressed: function(event) {
        if (event.matches(StandardKey.Find)) {
            root.focusSearch();
        } else if (event.matches(StandardKey.New)) {
            root.newEvent();
        } else if (event.key === Qt.Key_Escape && event.modifiers === Qt.NoModifier) {
            if (root.editing || root.detailsOpen) root.closeDetails();
            else if (root.filtersOpen) root.filtersOpen = false;
            else if (root.query) root.query = "";
            else root.organizer.closeCalendarApp();
        } else if (!root.editing && !root.pendingRequest && event.modifiers === Qt.AltModifier
            && (event.key === Qt.Key_Left || event.key === Qt.Key_Right)) {
            root.step(event.key === Qt.Key_Left ? -1 : 1);
        } else if (!root.editing && !root.pendingRequest && event.modifiers === Qt.ControlModifier
            && event.key >= Qt.Key_1 && event.key <= Qt.Key_3) {
            root.query = ""; root.changeMode(["month","week","agenda"][event.key - Qt.Key_1]);
        } else return;
        event.accepted = true;
    }
    Rectangle { anchors.fill: parent; color: Theme.tokens.surface }
    CalendarSidebar {
        id: sidebar
        calendar: root
        visible: root.hasSidebar || root.filtersOpen
        enabled: !root.editing && !root.pendingRequest && root.hasFilters
        z: root.hasSidebar ? 1 : 4
        width: Math.max(0, Math.min(root.composition.sidebarWidth, parent.width - Metrics.space6))
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.bottom: parent.bottom
    }
    Rectangle {
        anchors.fill: parent
        z: 3
        visible: !root.hasSidebar && root.filtersOpen
        color: Theme.tokens.scrim
        MouseArea { anchors.fill: parent; onClicked: root.filtersOpen = false }
    }
    ColumnLayout {
        id: center
        objectName: "calendar-planner"
        enabled: !root.editing && !root.pendingRequest && !(root.overlayDetails && root.detailsOpen) && (root.hasSidebar || !root.filtersOpen)
        x: root.composition.centerX
        width: root.composition.centerWidth
        height: parent.height
        spacing: 0
        ColumnLayout {
            Layout.fillWidth: true
            Layout.margins: Metrics.space3
            spacing: Metrics.space2
            RowLayout {
                Layout.fillWidth: true
                spacing: Metrics.space1
                PentadButton {
                    visible: !root.hasSidebar
                    iconSource: Qt.resolvedUrl("../../assets/icons/material/media/search-symbolic.svg")
                    accessibleName: root.tr("Search and calendars")
                    onClicked: { root.filtersOpen = true; root.focusSearch(); }
                }
                PentadButton {
                    visible: !root.hasSidebar
                    iconSource: Qt.resolvedUrl("../../assets/icons/material/controls/add-symbolic.svg")
                    accessibleName: root.tr("New event")
                    requestedEnabled: root.organizer.localEventWritable
                    onClicked: root.newEvent()
                }
                PentadButton { objectName: "calendar-app-today"; text: root.tr("Today"); onClicked: root.pickDay(root.today) }
                PentadButton { objectName: "calendar-app-previous"; chevron: "left"; accessibleName: root.tr("Previous period"); onClicked: root.step(-1) }
                PentadButton { objectName: "calendar-app-next"; chevron: "right"; accessibleName: root.tr("Next period"); onClicked: root.step(1) }
                PentadText {
                    leftPadding: Metrics.space2; Layout.fillWidth: true; Layout.minimumWidth: 0
                    role: center.width >= 575 ? "title" : "section"; font.weight: Font.DemiBold; wrapMode: Text.NoWrap; elide: Text.ElideRight
                    Accessible.role: Accessible.Heading
                    text: root.titleForDate()
                }
                PentadSegmented {
                    visible: center.width >= 575 && !root.searching
                    segmentObjectName: "calendar-mode-wide"; segmentMinimumWidth: 46
                    options: modes.options; value: root.viewMode
                    accessibleName: root.tr("Calendar view"); onActivated: value => root.changeMode(value)
                    fill: Theme.tokens.surfaceRaised
                }
            }
            PentadSegmented {
                id: modes
                visible: center.width < 575 && !root.searching
                segmentObjectName: "calendar-mode-compact"; segmentMinimumWidth: 46
                options: [{value:"month",label:root.tr("Month")},{value:"week",label:root.tr("Week")},{value:"agenda",label:root.tr("Agenda")}]
                value: root.viewMode; accessibleName: root.tr("Calendar view")
                onActivated: value => root.changeMode(value)
                fill: Theme.tokens.surfaceRaised
            }
            PentadText {
                visible: root.organizer.sourceErrors.length > 0
                Layout.fillWidth: true
                role: "caption"; color: Theme.tokens.error
                text: visible ? root.tr("Could not read: {sources}", {sources: root.organizer.sourceErrors.join(", ")}) : ""
            }
        }
        Loader {
            id: viewLoader
            Layout.fillWidth: true; Layout.fillHeight: true; Layout.minimumHeight: 0
            sourceComponent: root.effectiveMode === "week" ? weekPage : root.effectiveMode === "month" ? monthPage : agendaPage
        }
        Component { id: weekPage; CalendarWeek { calendar: root } }
        Component { id: monthPage; CalendarMonth { calendar: root } }
        Component { id: agendaPage; CalendarAgenda { calendar: root } }
    }
    CalendarInspector {
        id: inspector
        calendar: root; visible: root.detailsOpen; z: 2
        width: root.overlayDetails ? root.width : root.composition.inspectorWidth
        anchors.right: parent.right; anchors.top: parent.top; anchors.bottom: parent.bottom
    }
}
