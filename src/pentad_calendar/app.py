"""GUI entry point. Desktop-independent: Qt Quick + local SQLite, no shell IPC."""
from __future__ import annotations
import argparse
from datetime import date, datetime
from pathlib import Path
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
from PySide6.QtCore import QObject, QUrl, QLocale, Signal, Slot
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import QApplication, QSystemTrayIcon
from PySide6.QtQml import QQmlApplicationEngine
from .storage import Store
from .ics import events_from_ics

ROOT=Path(__file__).parent
LIMIT=2*1024*1024

def local_zone():
    try:
        if os.environ.get("TZ"):
            return ZoneInfo(os.environ["TZ"])
        with open("/etc/localtime","rb") as f:
            return ZoneInfo.from_file(f)
    except (ValueError,KeyError,OSError):
        return datetime.now().astimezone().tzinfo

class Native(QObject):
    sourceRead = Signal(str,str)
    def __init__(self, store=None):
        super().__init__()
        self.store=store or Store()
        self.pool=ThreadPoolExecutor(1)
        self.sources={}
        self.serial=0
        self.l10n=json.loads((ROOT/"ui/uk.json").read_text()) if QLocale.system().name().startswith("uk") else {}
        self.tray=None
        if QSystemTrayIcon.isSystemTrayAvailable():
            self.tray=QSystemTrayIcon(QIcon.fromTheme("x-office-calendar"),self)
            self.tray.setToolTip("Pentad Calendar")
            self.tray.show()

    @Slot(str,result=str)
    def label(self, msg):
        return self.l10n.get(msg,msg)

    @Slot(result=str)
    def load(self):
        return json.dumps(self.store.read(),ensure_ascii=False)

    @Slot(str,str,result=str)
    def commit(self, revision, raw):
        return json.dumps(self.store.save(revision,raw))

    @Slot(str,str)
    def alert(self, title, body):
        if self.tray and self.tray.supportsMessages():
            self.tray.showMessage(title,body)

    @Slot(QUrl,result=str)
    def openFile(self,url):
        try:
            if not url.isLocalFile():
                raise ValueError
            path=Path(url.toLocalFile())
            if not path.is_file() or path.suffix.lower()!=".ics" or len(self.sources)>=16:
                raise ValueError
            with path.open("rb") as f:
                data=f.read(LIMIT+1)
            if len(data)>LIMIT:
                raise ValueError
            text=data.decode("utf-8-sig")
            if not text.lstrip().upper().startswith("BEGIN:VCALENDAR"):
                raise ValueError
            self.serial+=1
            id_=f"ics-{self.serial}"
            self.sources[id_]=text
            return json.dumps({"id":id_,"label":path.name})
        except (ValueError,OSError):
            return "{}"

    @Slot(str,str,str,result=str)
    def readFileRange(self,source,start,end):
        self.serial+=1
        token=str(self.serial)
        text=self.sources.get(source,"")
        def parse():
            try:
                lo,hi=(datetime.fromisoformat(x.replace("Z","+00:00")) for x in (start,end))
                if not text or not 0 < (hi-lo).total_seconds() < 94*86400: raise ValueError
                result={"ok":True,"events":events_from_ics(text,lo,hi,local_zone())}
            except (ValueError,OverflowError,TypeError):
                result={"ok":False}
            self.sourceRead.emit(token,json.dumps(result,ensure_ascii=False))
        self.pool.submit(parse)
        return token

def make_window(app, *, initial_date="", ics=None, store=None):
    engine=QQmlApplicationEngine()
    native=Native(store)
    engine.setInitialProperties({"platformBridge":native,"initialDay":initial_date})
    engine.load(QUrl.fromLocalFile(str(ROOT/"ui/Main.qml")))
    if not engine.rootObjects(): raise RuntimeError("Could not load Pentad Calendar")
    if ics:
        url=QUrl.fromLocalFile(str(Path(ics).absolute()))
        engine.rootObjects()[0].addFile(url)
    return engine,native

def main(argv=None):
    p=argparse.ArgumentParser(description="Standalone Pentad Calendar")
    p.add_argument("--date",type=date.fromisoformat,help="initial date (YYYY-MM-DD)")
    p.add_argument("--ics",type=Path,help="open a read-only local iCalendar file for this session")
    args=p.parse_args(argv)
    app=QApplication([sys.argv[0]])
    app.setApplicationName("Pentad Calendar")
    app.setDesktopFileName("org.pentad.Calendar.Standalone")
    engine,native=make_window(app,initial_date=args.date.isoformat() if args.date else "",ics=args.ics)
    try: return app.exec()
    finally: native.pool.shutdown(wait=True,cancel_futures=True)

if __name__=="__main__": raise SystemExit(main())
