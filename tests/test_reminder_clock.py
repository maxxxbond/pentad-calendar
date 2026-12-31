"""Exercise the real Main.qml alarm clock in a private offscreen Qt session."""
import json
import os
import tempfile
import time
import unittest
from datetime import datetime
from pathlib import Path

try:
    from PySide6.QtCore import QCoreApplication, QEvent, QObject, QUrl, Slot
    from PySide6.QtWidgets import QApplication
    from PySide6.QtQml import QQmlApplicationEngine
    from PySide6.QtQuick import QQuickWindow  # register the QML window wrapper
    from pentad_calendar.app import Native, ROOT
    from pentad_calendar.storage import Store
except ImportError:
    QApplication = None


def timestamp(iso):
    return datetime.fromisoformat(iso).timestamp() * 1000


@unittest.skipIf(QApplication is None or not hasattr(time, "tzset"), "Qt and a POSIX local timezone are required")
class ReminderClockTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
        cls.app = QApplication.instance() or QApplication([])

    def setUp(self):
        prior = os.environ.get("TZ")
        def restore():
            if prior is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = prior
            time.tzset()
        self.addCleanup(restore)
        self.zone("Europe/Berlin")
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Store(Path(temp.name) / "fixture.sqlite")
        self.events = [
            {"uid":"event-timed", "title":"Timed fixture", "allDay":False,
             "start":"2027-03-27T23:10:00Z", "end":"2027-03-27T23:30:00Z",
             "note":"", "repeat":"daily", "reminderMinutes":10},
            {"uid":"event-day", "title":"All-day fixture", "allDay":True,
             "start":"2027-03-28", "end":"2027-03-29",
             "note":"", "repeat":"daily", "reminderMinutes":0},
        ]
        doc = {"schemaVersion":1, "tab":"calendar", "collapsed":False, "tasks":[], "localEvents":self.events}
        self.assertTrue(self.store.save("",json.dumps(doc))["ok"])
        class FixtureNative(Native):
            def __init__(self, store):
                super().__init__(store)
                self.alerts=[]
                self.unknown_zone=False
            @Slot(str,str)
            def alert(self, title, body):
                self.alerts.append((title,body))
            @Slot(result=str)
            def clockZone(self):
                return "" if self.unknown_zone else super().clockZone()
        self.bridge = FixtureNative(self.store)
        self.engine = QQmlApplicationEngine()
        self.engine.setInitialProperties({"platformBridge":self.bridge,"initialDay":"2027-03-28"})
        self.engine.load(QUrl.fromLocalFile(str(ROOT/"ui/Main.qml")))
        self.assertEqual(len(self.engine.rootObjects()),1)
        self.win = self.engine.rootObjects()[0]
        self.app.processEvents()
        self.org = self.win.findChild(QObject,"calendar-organizer")
        self.assertEqual(len(self.org.property("document").toVariant()["localEvents"]),2)
        def cleanup():
            self.win.close()
            self.bridge.shutdown()
            self.engine.deleteLater()
            QCoreApplication.sendPostedEvents(None,QEvent.Type.DeferredDelete)
            self.app.processEvents()
        self.addCleanup(cleanup)
        self.changes = []
        self.win.reminderPlanChanged.connect(lambda: self.changes.append(True))

    def zone(self, name):
        os.environ["TZ"] = name
        time.tzset()

    def advance(self, instant):
        self.win.advance(timestamp(instant))
        return self.win.property("reminderPlan").toVariant()

    def test_tick_midnight_edit_and_suspend(self):
        self.win.setProperty("lastCheck",timestamp("2027-03-27T22:59:49+00:00"))
        before = self.advance("2027-03-27T22:59:50+00:00")
        count = len(self.changes)
        for second in range(51,60):
            self.assertEqual(self.advance(f"2027-03-27T22:59:{second}+00:00"),before)
        self.assertEqual(len(self.changes),count)
        self.advance("2027-03-27T23:00:00+00:00")
        self.assertGreater(len(self.changes),count)
        self.assertEqual(sorted(title for title,_ in self.bridge.alerts),["All-day fixture","Timed fixture"])
        count = len(self.changes)
        self.advance("2027-03-27T23:00:01+00:00")
        self.assertEqual(len(self.changes),count)
        self.assertEqual(len(self.bridge.alerts),2)
        # Simulate the published state after a committed edit and deletion.
        changed=self.org.property("document").toVariant()
        changed["localEvents"][0]["title"]="Edited fixture"
        self.org.setProperty("document",changed)
        edited=self.win.property("reminderPlan").toVariant()
        self.assertTrue(any(m["title"]=="Edited fixture" for m in edited["moments"]))
        changed["localEvents"]=changed["localEvents"][1:]
        self.org.setProperty("document",changed)
        self.assertFalse(any(m["title"]=="Edited fixture" for m in self.win.property("reminderPlan").toVariant()["moments"]))
        # Across the spring transition and a multi-day suspend, retain late/duplicate policy.
        self.advance("2027-03-30T12:00:00+00:00")
        self.assertEqual(len(self.bridge.alerts),2)
        self.assertTrue(self.win.property("reminderContext").startswith("2027-03-30|"))

    def test_zone_same_offset_and_unknown_zone_fallback(self):
        first=self.advance("2027-03-28T12:00:00+00:00")
        count=len(self.changes)
        # Choose a zone with the same current offset, regardless of the season
        # running this test, but with different 2027-03-28 DST rules.
        berlin=self.win.property("clockZone")
        self.zone("Africa/Lagos" if berlin.endswith(":3600") else "Africa/Johannesburg")
        second=self.advance("2027-03-28T12:00:01+00:00")
        self.assertNotEqual(self.win.property("clockZone"),berlin)
        self.assertEqual(self.win.property("clockZone").rsplit(":",1)[-1],berlin.rsplit(":",1)[-1])
        self.assertGreater(len(self.changes),count)
        self.assertNotEqual(first,second)
        self.assertTrue(self.win.property("reminderContext").startswith("2027-03-28|"))
        self.zone("Europe/London")
        third=self.advance("2027-03-28T12:00:02+00:00")
        self.assertNotEqual(second,third)
        self.bridge.unknown_zone=True
        self.advance("2027-03-28T12:00:03+00:00")
        count=len(self.changes)
        self.advance("2027-03-28T12:00:04+00:00")
        self.assertGreater(len(self.changes),count)

    def test_focus_still_advances_every_tick(self):
        start=timestamp("2027-03-28T12:00:00+00:00")
        self.win.setProperty("lastCheck",start-1000)
        self.win.setProperty("focusSession",{"phase":"focus","startedAt":start-1499000,
            "endsAt":start+1000,"focusMinutes":25,"breakMinutes":5})
        self.win.advance(start)
        count=len(self.changes)
        self.win.advance(start+1000)
        self.assertEqual(self.win.property("focusSession").toVariant()["phase"],"break")
        self.assertEqual(self.bridge.alerts,[(self.bridge.label("Pentad Calendar"),self.bridge.label("Focus session done"))])
        self.assertEqual(len(self.changes),count)
        self.win.advance(start+301000)
        self.assertEqual(self.win.property("focusSession").toVariant()["phase"],"idle")
        self.assertEqual(self.bridge.alerts[-1],(self.bridge.label("Pentad Calendar"),self.bridge.label("Break is over")))

    def test_dst_fold_and_gap_keep_absolute_due_times(self):
        # Spring-forward does not change the already expanded day's alarm plan.
        self.win.setProperty("lastCheck",timestamp("2027-03-28T00:59:58+00:00"))
        before=self.advance("2027-03-28T00:59:59+00:00")
        self.assertEqual(self.advance("2027-03-28T01:00:00+00:00"),before)
        self.assertEqual(self.bridge.alerts,[])
        # A first occurrence in the second fall-back hour keeps its original UTC instant.
        document=self.org.property("document").toVariant()
        document["localEvents"]=[{"uid":"event-fold","title":"Fold fixture","allDay":False,
            "start":"2027-10-31T01:10:00.000Z","end":"2027-10-31T01:30:00.000Z",
            "note":"","repeat":"daily","reminderMinutes":10}]
        self.org.setProperty("document",document)
        self.win.setProperty("lastCheck",timestamp("2027-10-31T00:59:58+00:00"))
        self.advance("2027-10-31T00:59:59+00:00")
        self.assertEqual(self.bridge.alerts,[])
        self.advance("2027-10-31T01:00:00+00:00")
        self.assertEqual([x[0] for x in self.bridge.alerts],["Fold fixture"])
        self.advance("2027-10-31T01:00:01+00:00")
        self.assertEqual(len(self.bridge.alerts),1)
