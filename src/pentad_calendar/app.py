"""GUI entry point. Desktop-independent: Qt Quick + local SQLite, no shell IPC."""
from __future__ import annotations
import argparse
from datetime import date, datetime
from pathlib import Path
import json, os, shutil, sys
from zoneinfo import ZoneInfo
from PySide6.QtCore import QObject, QUrl, QLocale, QDateTime, QTimeZone, Signal, Slot, Qt
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import QApplication, QSystemTrayIcon
from PySide6.QtQml import QQmlApplicationEngine
from .storage import Store
from .range_queue import RangeQueue
from .ics import ComponentCache, events_from_components

ROOT=Path(__file__).parent
APP_ID="org.pentad.Calendar.Standalone"
LIMIT=2*1024*1024

def app_icon():
    # The file, not only the theme name: a virtual environment is outside the icon search path.
    return QIcon(str(ROOT/f"desktop/{APP_ID}.svg"))

def add_to_menu(command=None):
    """Put the launcher and its icon into the current user's application menu."""
    command=Path(command or shutil.which(sys.argv[0]) or sys.argv[0]).absolute()
    data=Path(os.environ.get("XDG_DATA_HOME") or Path.home()/".local/share")
    launcher=data/"applications"/f"{APP_ID}.desktop"
    icon=data/"icons/hicolor/scalable/apps"/f"{APP_ID}.svg"
    # Exec quoting: https://specifications.freedesktop.org/desktop-entry-spec/latest/exec-variables.html
    quoted=str(command)
    for char in '\\"`$':
        quoted=quoted.replace(char,"\\"+char)
    quoted='"'+quoted.replace("\\","\\\\").replace("%","%%")+'"'
    lines=[]
    for line in (ROOT/f"desktop/{APP_ID}.desktop").read_text().splitlines():
        if line.startswith("Exec="): line=f"Exec={quoted}"
        elif line.startswith("TryExec="): line="TryExec="+str(command).replace("\\","\\\\")
        lines.append(line)
    for target in (launcher,icon):
        target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(ROOT/f"desktop/{APP_ID}.svg",icon)
    launcher.write_text("\n".join(lines)+"\n")
    return launcher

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
    sourceOpened = Signal(str,str)
    _importFinished = Signal(str,object)
    def __init__(self, store=None):
        super().__init__()
        self.store=store or Store()
        self.range_queue=RangeQueue(self._range_result)
        self.import_queue=RangeQueue(self._import_result)
        self._importFinished.connect(self._finish_import, Qt.ConnectionType.QueuedConnection)
        self.imports=set()
        self.components=ComponentCache()
        self.sources={}
        self.serial=0
        self.l10n=json.loads((ROOT/"ui/uk.json").read_text()) if QLocale.system().name().startswith("uk") else {}
        self.tray=None
        if QSystemTrayIcon.isSystemTrayAvailable():
            self.tray=QSystemTrayIcon(app_icon(),self)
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

    @Slot(result=str)
    def clockZone(self):
        # Zone IDs distinguish regions with the same current offset but different
        # future DST rules. An unknown ID disables the reminder plan cache.
        zone = bytes(QTimeZone.systemTimeZoneId()).decode("utf-8", errors="replace")
        return f"{zone}:{QDateTime.currentDateTime().offsetFromUtc()}" if zone else ""

    @Slot(str,str)
    def alert(self, title, body):
        if self.tray and self.tray.supportsMessages():
            self.tray.showMessage(title,body)

    @Slot(QUrl,result=str)
    def openFile(self,url):
        if not url.isLocalFile() or len(self.sources)+len(self.imports)>=16:
            return ""
        path=Path(url.toLocalFile())
        if path.suffix.lower()!=".ics":
            return ""
        self.serial+=1
        token=str(self.serial)
        self.imports.add(token)
        def read():
            try:
                if not path.is_file():
                    raise ValueError
                with path.open("rb") as f:
                    data=f.read(LIMIT+1)
                if len(data)>LIMIT:
                    raise ValueError
                text=data.decode("utf-8-sig")
                if not text.lstrip().upper().startswith("BEGIN:VCALENDAR"):
                    raise ValueError
                return {"ok":True,"text":text,"label":path.name}
            except (ValueError,OSError):
                return {"ok":False}
        if not self.import_queue.submit(token,read):
            self.imports.discard(token)
            return ""
        return token

    def _import_result(self,token,result):
        try:
            self._importFinished.emit(token,result)
        except RuntimeError:
            pass  # Qt object already destroyed

    @Slot(str,object)
    def _finish_import(self,token,result):
        if token not in self.imports:
            return
        self.imports.remove(token)
        meta={}
        if result.get("ok"):
            id_=f"ics-{token}"
            self.sources[id_]=result["text"]
            meta={"id":id_,"label":result["label"]}
        self.sourceOpened.emit(token,json.dumps(meta))

    @Slot(str,str,str,result=str)
    def readFileRange(self,source,start,end):
        self.serial+=1
        token=str(self.serial)
        text=self.sources.get(source,"")
        def parse():
            try:
                lo,hi=(datetime.fromisoformat(x.replace("Z","+00:00")) for x in (start,end))
                if not text or not 0 < (hi-lo).total_seconds() < 94*86400: raise ValueError
                result={"ok":True,"events":events_from_components(self.components.get(source,text),lo,hi,local_zone())}
            except (ValueError,OverflowError,TypeError):
                result={"ok":False}
            return result
        return token if self.range_queue.submit(token,parse) else ""

    def _range_result(self,token,result):
        try:
            raw=json.dumps(result,ensure_ascii=False)
        except (TypeError,ValueError):
            raw='{"ok":false}'
        try:
            self.sourceRead.emit(token,raw)
        except RuntimeError:
            # The Qt receiver may already have been destroyed during shutdown.
            pass

    @Slot(str)
    def cancelFileRange(self,token):
        self.range_queue.cancel(token)

    def shutdown(self):
        self.imports.clear()
        self.import_queue.stop()
        self.range_queue.stop()
        self.import_queue.shutdown()
        self.range_queue.shutdown()
        self.components.clear()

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
    p.add_argument("--add-to-menu",action="store_true",help="add Pentad Calendar to your application menu and exit")
    args=p.parse_args(argv)
    if args.add_to_menu:
        print(f"Added {add_to_menu()}")
        return 0
    app=QApplication([sys.argv[0]])
    app.setApplicationName("Pentad Calendar")
    app.setDesktopFileName(APP_ID)
    app.setWindowIcon(app_icon())
    engine,native=make_window(app,initial_date=args.date.isoformat() if args.date else "",ics=args.ics)
    try: return app.exec()
    finally: native.shutdown()

if __name__=="__main__": raise SystemExit(main())
