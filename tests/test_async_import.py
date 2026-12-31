"""Offscreen bridge checks with generated files, never a desktop calendar."""
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

try:
    from PySide6.QtCore import QUrl
    from PySide6.QtWidgets import QApplication
    from pentad_calendar.app import Native, LIMIT
    from pentad_calendar.storage import Store
except ImportError:
    QApplication = None


@unittest.skipIf(QApplication is None, "PySide6 is required for native bridge checks")
class ImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
        cls.app = QApplication.instance() or QApplication([])

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.bridge = Native(Store(self.root / "calendar.sqlite"))
        self.addCleanup(self.bridge.shutdown)
        self.replies = []
        self.bridge.sourceOpened.connect(lambda token, raw: self.replies.append((token, json.loads(raw))))

    def pump_until(self, predicate):
        deadline = time.monotonic() + 5
        while not predicate() and time.monotonic() < deadline:
            self.app.processEvents()
            time.sleep(.001)
        self.assertTrue(predicate())

    def request(self, name, data):
        path = self.root / name
        path.write_bytes(data)
        return self.bridge.openFile(QUrl.fromLocalFile(str(path)))

    def test_validation_limits_and_gui_publication(self):
        valid = b"BEGIN:VCALENDAR\nEND:VCALENDAR\n"
        tokens = [
            self.request("good.ics", b"\xef\xbb\xbf" + valid),
            self.request("limit.ics", valid + b" " * (LIMIT - len(valid))),
            self.request("large.ics", valid + b" " * (LIMIT + 1 - len(valid))),
            self.request("bad-utf8.ics", valid + b"\xff"),
            self.request("bad-root.ics", b"not calendar"),
            self.bridge.openFile(QUrl.fromLocalFile(str(self.root / "missing.ics"))),
        ]
        self.assertTrue(all(tokens))
        self.assertFalse(self.request("wrong.txt", valid))
        self.assertFalse(self.bridge.openFile(QUrl("https://example.invalid/calendar.ics")))
        self.pump_until(lambda:len(self.replies)==6)
        self.assertEqual([x[0] for x in self.replies], tokens)
        self.assertEqual([bool(x[1].get("id")) for x in self.replies], [True,True,False,False,False,False])
        self.assertEqual(len(self.bridge.sources),2)
        self.assertFalse(self.bridge.imports)
        self.assertEqual(self.bridge.sources[self.replies[0][1]["id"]],valid.decode())

    def test_pending_reservations_cannot_exceed_source_limit(self):
        valid=b"BEGIN:VCALENDAR\nEND:VCALENDAR\n"
        path=self.root/"one.ics";path.write_bytes(valid)
        url=QUrl.fromLocalFile(str(path))
        tokens=[self.bridge.openFile(url) for _ in range(16)]
        self.assertTrue(all(tokens))
        self.assertEqual(len(set(tokens)),16)
        self.assertFalse(self.bridge.openFile(url))
        self.pump_until(lambda:len(self.replies)==16)
        self.assertEqual(len(self.bridge.sources),16)
        self.assertFalse(self.bridge.imports)
        self.assertFalse(self.bridge.openFile(url))

    def test_shutdown_suppresses_late_import(self):
        path=self.root/"slow.ics";path.write_bytes(b"BEGIN:VCALENDAR\nEND:VCALENDAR\n")
        started=threading.Event()
        release=threading.Event()
        original=Path.open
        def delayed(target,*args,**kwargs):
            if target == path:
                started.set()
                if not release.wait(5):
                    raise OSError("test gate")
            return original(target,*args,**kwargs)
        with patch.object(Path,"open",delayed):
            try:
                self.assertTrue(self.bridge.openFile(QUrl.fromLocalFile(str(path))))
                self.assertTrue(started.wait(5))
                releaser=threading.Timer(.05,release.set)
                releaser.start()
                self.bridge.shutdown()
                releaser.join(5)
                self.app.processEvents()
                self.assertFalse(self.bridge.imports)
                self.assertFalse(self.bridge.sources)
                self.assertFalse(self.replies)
            finally:
                release.set()

    def test_existing_source_reads_while_a_new_import_is_blocked(self):
        valid=(b"BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:test\n"
               b"DTSTART:20270101T120000Z\nDTEND:20270101T130000Z\n"
               b"SUMMARY:Example\nEND:VEVENT\nEND:VCALENDAR\n")
        self.request("existing.ics",valid)
        self.pump_until(lambda:len(self.replies)==1)
        source=self.replies[0][1]["id"]
        path=self.root/"blocked.ics";path.write_bytes(valid)
        started=threading.Event()
        release=threading.Event()
        original=Path.open
        def delayed(target,*args,**kwargs):
            if target == path:
                started.set()
                if not release.wait(5):
                    raise OSError("test gate")
            return original(target,*args,**kwargs)
        results=[]
        self.bridge.sourceRead.connect(lambda token,raw:results.append((token,json.loads(raw))))
        with patch.object(Path,"open",delayed):
            try:
                self.assertTrue(self.bridge.openFile(QUrl.fromLocalFile(str(path))))
                self.assertTrue(started.wait(5))
                token=self.bridge.readFileRange(source,"2027-01-01T00:00:00Z","2027-01-02T00:00:00Z")
                self.assertTrue(token)
                self.pump_until(lambda:len(results)==1)
                self.assertEqual(len(self.replies),1)
                self.assertEqual(results[0][0],token)
                self.assertTrue(results[0][1]["ok"])
                self.assertEqual(len(results[0][1]["events"]),1)
                self.assertEqual(results[0][1]["events"][0]["uid"],"test")
            finally:
                release.set()
        self.pump_until(lambda:len(self.replies)==2)
        self.assertEqual(len(self.bridge.sources),2)
