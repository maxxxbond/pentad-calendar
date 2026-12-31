import unittest
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pentad_calendar.ics import ComponentCache, events_from_components, events_from_ics


def fixture(title="Event"):
    return "\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
        "UID:test", "DTSTART:20270101T120000", "DTEND:20270101T130000",
        "RRULE:FREQ=DAILY;COUNT=40", "EXDATE:20270102T120000",
        "SUMMARY:" + title, "END:VEVENT", "END:VCALENDAR"])


class ComponentCacheTests(unittest.TestCase):
    def test_timezone_and_window_independent_components(self):
        cache = ComponentCache()
        text = fixture()
        first = cache.get("source", text)
        self.assertFalse(cache.entries)
        prepared = cache.get("source", text)
        self.assertEqual(prepared, first)
        self.assertIs(cache.get("source", text), prepared)
        for zone in (timezone.utc, ZoneInfo("Europe/Warsaw"), ZoneInfo("America/New_York")):
            for day in (1, 2, 15, 30):
                start = datetime(2027, 1, day, tzinfo=zone)
                end = datetime(2027, 2, 1, tzinfo=zone)
                self.assertEqual(events_from_components(prepared, start, end, zone), events_from_ics(text, start, end, zone))
        changed = fixture("New")
        self.assertIsNot(cache.get("source", changed), prepared)
        self.assertFalse(cache.entries)
        cache.get("source", changed)
        self.assertEqual(len(cache.entries), 1)
        self.assertGreater(cache.bytes, 0)
        cache.clear()
        self.assertEqual(cache.bytes, 0)
        self.assertFalse(cache.entries)

    def test_lru_budget_and_oversize(self):
        text = fixture()
        sample = ComponentCache()
        sample.get("source", text)
        sample.get("source", text)
        charge = sample.bytes
        cache = ComponentCache(budget=charge * 2, limit=2)
        cache.get("first", text)
        first = cache.get("first", text)
        cache.get("second", text)
        second = cache.get("second", text)
        self.assertIs(cache.get("first", text), first)
        cache.get("third", text)
        self.assertIn("second", cache.entries)
        self.assertNotIn("third", cache.entries)
        for _ in range(3):
            cache.get("third", text)
        self.assertIn("third", cache.entries)
        self.assertNotIn("second", cache.entries)
        self.assertLessEqual(cache.bytes, cache.budget)
        small = ComponentCache(budget=charge-1)
        self.assertEqual(small.get("source", text), first)
        self.assertEqual(small.get("source", text), first)
        self.assertFalse(small.entries)
        self.assertEqual(small.bytes, 0)
        self.assertIn("source", small.estimates)
        # Repeated oversized reads do not charge their lexical tree again.
        small._size = lambda value: self.fail("repeated oversized charge")
        self.assertEqual(small.get("source", text), first)
        small.clear()
        self.assertFalse(small.estimates)

    def test_cyclic_sources_do_not_thrash_and_a_hot_shift_can_replace_stale_entries(self):
        text = fixture()
        sample = ComponentCache()
        sample.get("source", text)
        sample.get("source", text)
        cache = ComponentCache(budget=sample.bytes*4, limit=16)
        resident = {}
        for round_ in range(5):
            for source in range(16):
                value = cache.get(source, text)
                if round_ == 1 and source < 4:
                    resident[source] = value
                if round_ > 1 and source < 4:
                    self.assertIs(value, resident[source])
                self.assertLessEqual(cache.bytes, cache.budget)
                self.assertLessEqual(len(cache.estimates), cache.limit)
        for _ in range(17):
            hot = cache.get(15, text)
        self.assertIs(cache.get(15, text), hot)
        self.assertIn(15, cache.entries)
        self.assertLessEqual(cache.bytes, cache.budget)
