import os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from PySide6.QtGui import QGuiApplication
from pentad_calendar.app import APP_ID, add_to_menu, app_icon

class MenuEntryTest(unittest.TestCase):
    def test_launcher_runs_the_given_command_and_brings_its_icon(self):
        with tempfile.TemporaryDirectory() as td, patch.dict(os.environ,XDG_DATA_HOME=td):
            launcher=add_to_menu("/opt/my apps/100%/pentad-calendar")
            text=launcher.read_text()
            self.assertIn('Exec="/opt/my apps/100%%/pentad-calendar"\n',text)
            self.assertIn("TryExec=/opt/my apps/100%/pentad-calendar\n",text)
            self.assertIn(f"Icon={APP_ID}\n",text)
            self.assertTrue((Path(td)/f"icons/hicolor/scalable/apps/{APP_ID}.svg").is_file())

    def test_icon_is_drawn_from_the_package(self):
        os.environ.setdefault("QT_QPA_PLATFORM","offscreen")
        app=QGuiApplication.instance() or QGuiApplication([])
        self.assertFalse(app_icon().pixmap(64,64).isNull())

if __name__=="__main__": unittest.main()
