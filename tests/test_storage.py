import json
from pathlib import Path
import tempfile
import unittest
from pentad_calendar.storage import Store
from pentad_calendar.ics import events_from_ics
from datetime import datetime, timezone

class StorageTests(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.path=Path(self.t.name)/"data"/"organizer.sqlite3"
        self.store=Store(self.path)
    def test_new_and_concurrent_write(self):
        self.assertEqual(self.store.read(),{"ok":True,"revision":"","doc":None})
        doc={"schemaVersion":1,"tasks":[],"tab":"calendar","collapsed":False,"localEvents":[]}
        self.assertTrue(self.store.save("",json.dumps(doc))["ok"])
        self.assertEqual(Store(self.path).save("",json.dumps(doc))["reason"],"conflict")
        self.assertEqual(Store(self.path).read()["doc"],doc)
    def test_bad_schema_cannot_replace(self):
        self.assertFalse(self.store.save("",'{"schemaVersion":2}')["ok"])
        self.assertIsNone(self.store.read()["doc"])
    def test_invalid_store_untouched(self):
        self.path.parent.mkdir(); self.path.write_bytes(b"not a database")
        self.assertFalse(self.store.read()["ok"])
        self.assertFalse(self.store.save("",'{"schemaVersion":1}')["ok"])
        self.assertEqual(self.path.read_bytes(),b"not a database")
    def test_bounded_range_recurring_ics(self):
        raw="BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:u\nSUMMARY:Lunch\nDTSTART:20270101T120000Z\nDTEND:20270101T130000Z\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE:20270102T120000Z\nEND:VEVENT\nEND:VCALENDAR"
        rows=events_from_ics(raw,datetime(2027,1,1,tzinfo=timezone.utc),datetime(2027,1,4,tzinfo=timezone.utc),timezone.utc)
        self.assertEqual([r["start"] for r in rows],["2027-01-01T12:00:00+00:00","2027-01-03T12:00:00+00:00"])
if __name__=="__main__":unittest.main()
