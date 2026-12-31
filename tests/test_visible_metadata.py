from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from pentad_calendar import ics


class VisibleMetadataTests(TestCase):
    def test_links_keep_priority_order_and_stop_after_five_distinct(self):
        long = "https://fixture.invalid/" + "a" * 600
        props = [
            ("DESCRIPTION", {}, "https://fixture.invalid/late\\nhttps://fixture.invalid/end"),
            ("URL", {}, "http://insecure.invalid https://fixture.invalid/one,"),
            ("CONFERENCE", {}, "https://fixture.invalid/one https://fixture.invalid/two!"),
            ("X-GOOGLE-CONFERENCE", {}, long),
            ("X-MICROSOFT-ONLINEMEETINGURL", {}, "https://fixture.invalid/four"),
        ]
        self.assertEqual(ics.links_of(props), [
            "https://fixture.invalid/one", "https://fixture.invalid/two", long[:500],
            "https://fixture.invalid/four", "https://fixture.invalid/late",
        ])
        props.append(("URL", {}, "https://fixture.invalid/five https://fixture.invalid/six"))
        with patch.object(ics, "unescape", wraps=ics.unescape) as unescape:
            self.assertEqual(ics.links_of(props)[-1], "https://fixture.invalid/five")
            unescape.assert_not_called()  # field priority fills the budget first

    def test_only_visible_components_read_metadata_once(self):
        text = r"""BEGIN:VCALENDAR
BEGIN:VEVENT
UID:series
DTSTART:20270101T120000Z
DTEND:20270101T123000Z
RRULE:FREQ=DAILY;COUNT=5
EXDATE:20270102T120000Z
SUMMARY:Series\, main
LOCATION:Room\; A
DESCRIPTION:https://fixture.invalid/series
BEGIN:VALARM
TRIGGER:-PT15M
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:series
RECURRENCE-ID:20270103T120000Z
DTSTART:20270104T130000Z
DTEND:20270104T133000Z
SUMMARY:Moved
URL:https://fixture.invalid/moved
END:VEVENT
BEGIN:VEVENT
UID:series
RECURRENCE-ID:20270105T120000Z
DTSTART:20270105T120000Z
DTEND:20270105T123000Z
STATUS:CANCELLED
SUMMARY:Cancelled
URL:https://fixture.invalid/cancelled
END:VEVENT
BEGIN:VEVENT
UID:all-day
DTSTART;VALUE=DATE:20270102
DURATION:P1D
LOCATION:Outside
END:VEVENT
BEGIN:VEVENT
UID:outside
DTSTART:20270120T120000Z
DTEND:20270120T123000Z
SUMMARY:Outside window
URL:https://fixture.invalid/outside
END:VEVENT
END:VCALENDAR"""
        lo = datetime(2027, 1, 1, tzinfo=timezone.utc)
        hi = datetime(2027, 1, 6, tzinfo=timezone.utc)
        prepared = ics.components(ics.unfold(text), "VEVENT")
        with patch.object(ics, "links_of", wraps=ics.links_of) as links:
            rows = ics.events_from_components(prepared, lo, hi, timezone.utc)
            self.assertEqual(links.call_count, 3)
        self.assertEqual([(r["title"], r["location"], r["start"], r["alarms"], r["links"]) for r in rows], [
            ("Series, main", "Room; A", "2027-01-01T12:00:00+00:00", [15], ["https://fixture.invalid/series"]),
            ("Series, main", "Room; A", "2027-01-04T12:00:00+00:00", [15], ["https://fixture.invalid/series"]),
            ("Moved", "", "2027-01-04T13:00:00+00:00", [], ["https://fixture.invalid/moved"]),
            ("(untitled)", "Outside", "2027-01-02", [], []),
        ])
        self.assertTrue(rows[-1]["allDay"])
        with patch.object(ics, "MAX_INSTANCES", 1), patch.object(ics, "links_of", wraps=ics.links_of) as links:
            self.assertEqual(ics.events_from_components(prepared, lo, hi, timezone.utc), rows[:1])
            self.assertEqual(links.call_count, 1)
