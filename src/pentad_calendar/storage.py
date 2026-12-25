"""Private, revision-checked local storage. Never opens Pentad Shell's settings."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3

class Store:
    def __init__(self, path=None):
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home()/".local/share")
        if not base.is_absolute():
            base = Path.home()/".local/share"
        self.path = Path(path) if path else base/"pentad-calendar"/"organizer.sqlite3"

    def connect(self):
        self.path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        conn = sqlite3.connect(self.path, isolation_level=None, timeout=1)
        try:
            version, = conn.execute("PRAGMA user_version").fetchone()
            if version not in (0, 1):
                raise ValueError("unsupported schema")
            conn.execute("CREATE TABLE IF NOT EXISTS organizer(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)")
            if not version:
                conn.execute("PRAGMA user_version=1")
            return conn
        except BaseException:
            conn.close()
            raise

    def read(self):
        try:
            with closing(self.connect()) as conn:
                row = conn.execute("SELECT revision,data FROM organizer WHERE id=1").fetchone()
            return {"ok": True,"revision":str(row[0]) if row else "", "doc":json.loads(row[1]) if row else None}
        except (ValueError, OSError, sqlite3.Error):
            return {"ok":False,"reason":"invalid"}

    def save(self, expected, raw):
        if not isinstance(raw, str) or len(raw)>6000000:
            return {"ok":False,"reason":"invalid"}
        try:
            doc=json.loads(raw)
            if not isinstance(doc,dict) or doc.get("schemaVersion")!=1:
                return {"ok":False,"reason":"invalid"}
            with closing(self.connect()) as conn:
                conn.execute("BEGIN IMMEDIATE")
                row=conn.execute("SELECT revision FROM organizer WHERE id=1").fetchone()
                if str(row[0] if row else "") != expected:
                    return {"ok":False,"reason":"conflict"}
                rev=row[0]+1 if row else 1
                conn.execute("INSERT INTO organizer VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data",(rev,raw))
                conn.commit()
                return {"ok":True,"revision":str(rev)}
        except (ValueError, OSError, sqlite3.Error):
            return {"ok":False,"reason":"io"}
