"""Actual Qt UI: click/key edit, save, reopen in a different process, then delete."""
import os, sys, json, subprocess, tempfile, time
from pathlib import Path
from PySide6.QtCore import Qt, QObject, QPointF, QUrl, qInstallMessageHandler
from PySide6.QtWidgets import QApplication
from PySide6.QtQuick import QQuickWindow
from PySide6.QtTest import QTest
from pentad_calendar.app import make_window
from pentad_calendar.storage import Store

def main():
    if len(sys.argv)==1:
        with tempfile.TemporaryDirectory() as td:
            env=dict(os.environ,XDG_DATA_HOME=td,PYTHONDONTWRITEBYTECODE="1")
            for phase in ("write","reopen","narrow"):
                subprocess.run([sys.executable,__file__,phase],env=env,check=True)
        return
    warnings=[]
    def msg(kind,ctx,text):
        if getattr(kind,"value",int(kind))>=1:
            warnings.append(text)
    qInstallMessageHandler(msg)
    app=QApplication([])
    engine,bridge=make_window(app,initial_date="2027-01-18")
    win=engine.rootObjects()[0]
    def pump(ms=90): QTest.qWait(ms); app.processEvents()
    def elem(name):
        # Delegates are often QObject-parented to components but always live under the window's item tree.
        def visit(item):
            if item.objectName()==name and item.isVisible(): return item
            for child in item.childItems():
                r=visit(child)
                if r is not None: return r
        result=visit(win.contentItem()); assert result is not None, f"not visible: {name}"
        return result
    def click(name):
        item=elem(name);assert item.isEnabled(),name
        xy=item.mapToScene(QPointF(item.width()/2,item.height()/2)).toPoint()
        QTest.mouseClick(win,Qt.MouseButton.LeftButton,Qt.KeyboardModifier.NoModifier,xy);pump()
    def type_field(name,text):
        field=elem(name);field.forceActiveFocus();QTest.keyClick(win,Qt.Key.Key_A,Qt.KeyboardModifier.ControlModifier)
        for c in text:QTest.keyClick(win,ord(c.upper()),Qt.KeyboardModifier.ShiftModifier if c.isupper() else Qt.KeyboardModifier.NoModifier)
        pump(30)
    def hot(key):QTest.keyClick(win,key,Qt.KeyboardModifier.ControlModifier);pump()
    if sys.argv[1]=="narrow":
        win.resize(420,400)
    win.requestActivate();pump()
    ws=elem("calendar-workspace");org=win.findChild(QObject,"calendar-organizer");assert org.property("localEventWritable")
    db=Store()
    if sys.argv[1]=="narrow":
        hot(Qt.Key.Key_N)
        title=elem("calendar-editor-title")
        save=elem("calendar-editor-save")
        def fully_visible(item):
            point=item.mapToScene(QPointF(0,0))
            return point.x()>=0 and point.y()>=0 and point.x()+item.width()<=win.width()+1 and point.y()+item.height()<=win.height()+1
        assert fully_visible(save), "Save must be accessible without scrolling at the minimum window size"
        click("calendar-editor-save")
        assert title.hasActiveFocus() and db.read()["doc"]["localEvents"]==[]
        type_field("calendar-editor-title","NARROW FIXTURE")
        click("calendar-editor-save")
        assert db.read()["doc"]["localEvents"][0]["title"]=="NARROW FIXTURE"
        print("narrow: visible Save, title validation and real GUI save at 420×400")
    elif sys.argv[1]=="write":
        hot(Qt.Key.Key_N)
        type_field("calendar-editor-title","FIRST EVENT")
        type_field("calendar-editor-start-time","14:00")
        assert elem("calendar-editor-end-time").property("text")=="15:00", "The end must follow a later start"
        elem("calendar-editor-repeat").setProperty("currentIndex",1)
        click("calendar-editor-save")
        row=db.read()["doc"]["localEvents"][0]
        assert row["title"]=="FIRST EVENT" and row["repeat"]=="daily",row
        click("calendar-app-edit");type_field("calendar-editor-title","EDITED EVENT");click("calendar-editor-save")
        assert db.read()["doc"]["localEvents"][0]["title"]=="EDITED EVENT"
        # Stale independent writer against revision 1 cannot clobber edit at revision 2.
        assert db.save("1",json.dumps(db.read()["doc"]))=={"ok":False,"reason":"conflict"}
        print("write: GUI create, daily recurrence, save, edit, stale write rejected")
    else:
        assert db.read()["doc"]["localEvents"][0]["title"]=="EDITED EVENT"
        hot(Qt.Key.Key_1);assert ws.property("viewMode")=="month"
        hot(Qt.Key.Key_2);assert ws.property("viewMode")=="week"
        hot(Qt.Key.Key_3);assert ws.property("viewMode")=="agenda"
        hot(Qt.Key.Key_F); assert elem("calendar-app-search").hasActiveFocus()
        if ws.property("filtersOpen"):
            QTest.keyClick(win,Qt.Key.Key_Escape);pump()
        rows=org.property("events").toVariant()
        assert len(rows)>7 and all(e["title"]=="EDITED EVENT" for e in rows)
        # Activate an actual rendered occurrence: matching by accessible name is independent of locale.
        def items(x):
            yield x
            for c in x.childItems(): yield from items(c)
        evt=next(x for x in items(win.contentItem()) if x.objectName().startswith("calendar-agenda-event") and x.isVisible())
        # Press rather than bypassing an off-screen scroll item's geometry.
        click("calendar-agenda-event"); assert ws.property("detailsOpen"), (evt.property("accessibleName"),warnings)
        click("calendar-app-delete");click("calendar-app-confirm-delete")
        assert db.read()["doc"]["localEvents"]==[]
        # Read-only local calendar; contents must survive open, filtering and close.
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/"test.ics"
            raw=b"BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:test1\nDTSTART;VALUE=DATE:20270118\nDTEND;VALUE=DATE:20270119\nSUMMARY:Imported event\nEND:VEVENT\nEND:VCALENDAR\n"
            path.write_bytes(raw);win.addFile(QUrl.fromLocalFile(str(path)));pump(300)
            for _ in range(100):
                rows=org.property("events").toVariant()
                if rows: break
                time.sleep(.015);pump(10)
            assert any(r["title"]=="Imported event" and r["editable"] is False for r in rows),(rows,org.property("monthKey"),org.property("sourceErrors").toVariant(),win.property("status"),win.property("waiters").toVariant(),warnings)
            assert path.read_bytes()==raw
        win.focusAction(); assert win.property("focusSession").toVariant()["phase"]=="focus"
        win.focusAction(); assert win.property("focusSession").toVariant()["phase"]=="idle"
        print("reopen: persisted edit, real GUI delete, month/week/agenda hotkeys, search focus, read-only ICS, focus start/stop")
    assert not warnings,warnings
    win.close();bridge.shutdown();print("Qt warnings: 0")
if __name__=="__main__":main()
