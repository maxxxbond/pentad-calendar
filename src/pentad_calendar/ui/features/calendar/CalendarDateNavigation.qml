pragma ComponentBehavior: Bound
import QtQuick
import "../../logic/organizer.mjs" as Org
import "../../logic/calendar-workspace.mjs" as Dates

// The date grid has one Tab stop; event rows keep their own controls and Tab order.
QtObject {
    id: navigation
    required property var calendar
    required property var dates
    property string preferredKey: ""
    readonly property string tabKey: keyIndex(preferredKey) >= 0 ? preferredKey : calendar.shownKey

    property Connections followSelection: Connections {
        target: navigation.calendar
        function onShownKeyChanged() { navigation.preferredKey = ""; }
    }

    function keyIndex(key) {
        if (!key) return -1;
        return calendar.month.findIndex(day => Org.dayKey(day) === key);
    }

    function focusDate(key) {
        const index = keyIndex(key);
        const cell = index >= 0 ? dates.itemAt(index) : null;
        if (!cell) return false;
        const item = cell.dateControl;
        if (!item) return false;
        item.forceActiveFocus(Qt.TabFocusReason);
        return true;
    }

    function handle(date, event, mirrored) {
        if (event.modifiers !== Qt.NoModifier) return;
        const directions = {
            [Qt.Key_Left]: mirrored ? "right" : "left", [Qt.Key_Right]: mirrored ? "left" : "right",
            [Qt.Key_Up]: "up", [Qt.Key_Down]: "down",
            [Qt.Key_Home]: "home", [Qt.Key_End]: "end"
        };
        const target = Dates.dateWithDirection(date, directions[event.key], calendar.organizer.firstDayOfWeek);
        if (!target) return;
        const key = Org.dayKey(target);
        // Beyond the visible six weeks, reveal the destination month first. Changing month
        // clears the inspector just like the normal month navigation; it does not open a day.
        const newMonth = keyIndex(key) < 0;
        if (newMonth) calendar.navigate(target);
        preferredKey = key;
        if (newMonth || !focusDate(key)) Qt.callLater(function() { navigation.focusDate(key); });
        event.accepted = true;
    }
}
