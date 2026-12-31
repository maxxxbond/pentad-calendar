from datetime import date, datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch
from zoneinfo import ZoneInfo
from pentad_calendar import ics

class RecurrenceWindowTests(TestCase):
    def setUp(self):
        self.utc = timezone.utc

    def test_long_monthly_rule_skips_invalid_dates_and_old_periods(self):
        lo = datetime(2026, 2, 1, tzinfo=self.utc)
        hi = datetime(2026, 5, 1, tzinfo=self.utc)
        with patch.object(ics, "add_months", wraps=ics.add_months) as add_months:
            result = ics.expand(date(1990, 1, 31), "FREQ=MONTHLY", hi, self.utc, lo)
        self.assertEqual(result, [date(2026, 3, 31)])
        self.assertLess(add_months.call_count, 8)

    def test_leap_year_and_count(self):
        lo = datetime(2026, 1, 1, tzinfo=self.utc)
        hi = datetime(2029, 1, 1, tzinfo=self.utc)
        start = date(2000, 2, 29)
        self.assertEqual(ics.expand(start, "FREQ=YEARLY", hi, self.utc, lo), [date(2028, 2, 29)])
        self.assertEqual(ics.expand(start, "FREQ=YEARLY;COUNT=4", hi, self.utc, lo), [])
        self.assertEqual(ics.expand(start, "FREQ=YEARLY;UNTIL=20240229", hi, self.utc, lo), [])

    def test_date_window_timezone_boundary(self):
        tz = ZoneInfo("America/New_York")
        start = datetime(2000, 1, 31, 23, 30, tzinfo=tz)
        lo = datetime(2026, 2, 1, 3, tzinfo=self.utc)
        hi = datetime(2026, 2, 2, tzinfo=self.utc)
        self.assertEqual(ics.expand(start, "FREQ=MONTHLY", hi, self.utc, lo),
                         [datetime(2026, 1, 31, 23, 30, tzinfo=tz)])

    def test_overlap_exdate_and_override(self):
        text = """BEGIN:VCALENDAR
BEGIN:VEVENT
UID:span
DTSTART;VALUE=DATE:20000129
DURATION:P4D
RRULE:FREQ=MONTHLY
EXDATE;VALUE=DATE:20260228
SUMMARY:Span
END:VEVENT
BEGIN:VEVENT
UID:span
RECURRENCE-ID;VALUE=DATE:20260129
DTSTART;VALUE=DATE:20260130
DURATION:P4D
SUMMARY:Moved
END:VEVENT
END:VCALENDAR"""
        lo = datetime(2026, 2, 1, tzinfo=self.utc)
        hi = datetime(2026, 2, 5, tzinfo=self.utc)
        rows = ics.events_from_ics(text, lo, hi, self.utc)
        self.assertEqual([(r["title"], r["start"], r["end"]) for r in rows],
                         [("Moved", "2026-01-30", "2026-02-03")])
