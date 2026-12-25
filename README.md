# Pentad Calendar
A standalone Qt Quick desktop app extracted from Pentad. No installed Pentad shell, Hyprland, Quickshell, or compositor-specific IPC is needed. General-purpose Linux with Python 3.10+, PySide6/Qt Quick, the appropriate Wayland or X11 platform plugin and a functional display session is the target, not a support claim for every Linux/architecture.

Install in a virtual environment: `python3 -m venv .venv && .venv/bin/pip install .`, then `.venv/bin/pentad-calendar`. Alternatively, `pipx install .`. For the desktop launcher the executable must be on the graphical session's PATH; virtual environments do not automatically register launchers with the desktop menu. On a distro that packages PySide6, use its QtQuick/Dialog/Widgets/SVG modules; no distro package or Flatpak is published here. Run `pentad-calendar --date 2026-12-25` or open a local file with `--ics path/to/events.ics`.

Month/week/agenda, keyboard navigation, search and source filters, local event creation/edit/delete, all-day/timed and recurring events; local .ics files are opened read-only for the current session. Ctrl+N = new, Ctrl+F = search, Ctrl+1/2/3 = month/week/agenda, Alt+Left/Right = period; Escape backs out. Click Focus to start a 25-minute session followed by a five-minute break. Local event reminders run only while the app is open. If the desktop does not supply a notification tray, reminders still appear in the app. No remote/calendar writeback, background service, native system DND, app tracking or CalDAV/URL synchronization in this slice.

Local data is separate from shell data: `$XDG_DATA_HOME/pentad-calendar/organizer.sqlite3` (defaults to `~/.local/share`). No automatic import, sharing or overwrite of Pentad's existing organizer. Close before backing up. Local writes use SQLite transactions and compare revisions; concurrent stale writes are rejected. There are no telemetry or account requirements.


## Verification
Install in an isolated virtual environment, then run `node --test tests/*.test.mjs`, `python -m unittest discover -s tests -p 'test_*.py'` and `QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software python tests/desktop_flow.py`. The latter runs two independent processes against a temporary XDG directory. Drop the offscreen setting for a real desktop.

Validated on a Linux x86_64 runner with Python 3.12 and Qt/PySide6 Essentials 6.12.1. The Qt offscreen test drives real QML editor controls and hotkeys; it is **not** a GNOME, Plasma, Hyprland or Niri Wayland session. A clean packaged application is also tested away from the source checkout. No existing host settings are modified. A compositor/desktop compatibility matrix and distro package publication are follow-ups, not claims made by these tests.
