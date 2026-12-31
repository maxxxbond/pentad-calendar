"""Read-only, local iCalendar parser extracted from Pentad (see NOTICE.md)."""
from __future__ import annotations

import re
import sys
from collections import OrderedDict
from datetime import date, datetime, timedelta, timezone
from itertools import chain


try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover - Python < 3.9
    ZoneInfo = None

MAX_INSTANCES = 2000
WEEKDAYS = {"MO": 0, "TU": 1, "WE": 2, "TH": 3, "FR": 4, "SA": 5, "SU": 6}
DURATION = re.compile(r"^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")


class CalendarError(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


# ---- iCalendar ----

def unfold(text: str) -> list[str]:
    lines: list[str] = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        elif raw:
            lines.append(raw)
    return lines


def split_line(line: str) -> tuple[str, dict, str]:
    """NAME;PARAM=a;PARAM2="b":value → ("NAME", {"PARAM": "a", ...}, "value")."""
    quoted = False
    for index, char in enumerate(line):
        if char == '"':
            quoted = not quoted
        elif char == ":" and not quoted:
            head, value = line[:index], line[index + 1:]
            break
    else:
        return line.upper(), {}, ""
    parts = head.split(";")
    params = {}
    for part in parts[1:]:
        key, _, item = part.partition("=")
        params[key.upper()] = item.strip('"')
    return parts[0].upper(), params, value


def unescape(value: str) -> str:
    return re.sub(r"\\([\\;,nN])", lambda match: "\n" if match.group(1) in "nN" else match.group(1), value)


def components(lines: list[str], name: str) -> list[dict]:
    """Every component `name` (VEVENT) as {"props": [(name, params, value)], "alarms": [[...]]}."""
    found, stack = [], []
    for line in lines:
        key, params, value = split_line(line)
        if key == "BEGIN":
            stack.append({"name": value.upper(), "props": [], "children": []})
        elif key == "END" and stack:
            done = stack.pop()
            if stack:
                stack[-1]["children"].append(done)
            if done["name"] == name and not any(item["name"] == name for item in stack):
                found.append(done)
        elif stack:
            stack[-1]["props"].append((key, params, value))
    return found


def zone(name: str | None, local):
    if not name or ZoneInfo is None:
        return local
    try:
        return ZoneInfo(name.strip("/"))
    except Exception:
        return local


def parse_value(params: dict, value: str, local):
    """A DATE as date, a DATE-TIME as an aware datetime (floating times are local)."""
    value = value.strip()
    if params.get("VALUE") == "DATE" or re.fullmatch(r"\d{8}", value):
        raw = value[:8]
        if len(raw) == 8 and raw.isascii() and raw.isdigit():
            return date(int(raw[:4]), int(raw[4:6]), int(raw[6:8]))
        return datetime.strptime(raw, "%Y%m%d").date()
    match = re.fullmatch(r"(\d{8}T\d{6})(Z?)", value)
    if not match:
        raise ValueError(value)
    raw = match.group(1)
    # The grammar above already validates the fixed-width ASCII form.
    # Construct it directly; preserve strptime for non-ASCII digits.
    if raw.isascii():
        moment = datetime(int(raw[:4]), int(raw[4:6]), int(raw[6:8]),
                          int(raw[9:11]), int(raw[11:13]), int(raw[13:15]))
    else:
        moment = datetime.strptime(raw, "%Y%m%dT%H%M%S")
    if match.group(2):
        return moment.replace(tzinfo=timezone.utc)
    return moment.replace(tzinfo=zone(params.get("TZID"), local))


def parse_duration(value: str) -> timedelta | None:
    match = DURATION.match(value.strip())
    if not match:
        return None
    sign, weeks, days, hours, minutes, seconds = match.groups()
    delta = timedelta(weeks=int(weeks or 0), days=int(days or 0), hours=int(hours or 0),
                      minutes=int(minutes or 0), seconds=int(seconds or 0))
    return -delta if sign == "-" else delta


def first(props, name):
    return next(((params, value) for key, params, value in props if key == name), (None, None))


def alarms_of(component) -> list[int]:
    """Minutes before the start for each display or audio alarm relative to the start."""
    minutes = []
    for child in component["children"]:
        if child["name"] != "VALARM":
            continue
        params, value = first(child["props"], "TRIGGER")
        if value is None or (params or {}).get("RELATED", "START") != "START":
            continue
        delta = parse_duration(value)
        if delta is not None and delta <= timedelta(0):
            minutes.append(int(-delta.total_seconds() // 60))
    return sorted(set(minutes))


def to_datetime(value, local) -> datetime:
    return value if isinstance(value, datetime) else datetime(value.year, value.month, value.day, tzinfo=local)


def add_months(moment, months: int):
    month = moment.month - 1 + months
    year = moment.year + month // 12
    month = month % 12 + 1
    try:
        return moment.replace(year=year, month=month)
    except ValueError:
        return None  # the 31st in a shorter month: RFC 5545 skips it


def nth_weekdays(year: int, month: int, rules: list[tuple[int, int]]) -> list[int]:
    """Days of `month` matching BYDAY rules like (0, MO) every Monday, (1, MO) first, (-1, FR) last."""
    days = []
    last = (date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)).day
    for ordinal, weekday in rules:
        matches = [day for day in range(1, last + 1) if date(year, month, day).weekday() == weekday]
        if ordinal == 0:
            days.extend(matches)
        elif -len(matches) <= ordinal <= len(matches) and ordinal != 0:
            days.append(matches[ordinal - 1] if ordinal > 0 else matches[ordinal])
    return sorted(set(days))


def expand(start, rule: str, until_limit, local, since=None) -> list:
    """Occurrence starts of an RRULE from `start` up to `until_limit` (inclusive bound for scanning).

    Occurrences before `since` are counted, for COUNT, but not returned, so a rule that began years
    ago still reaches the range that was asked for.
    """
    parts = dict(item.split("=", 1) for item in rule.split(";") if "=" in item)
    freq = parts.get("FREQ", "").upper()
    interval = max(1, int(parts.get("INTERVAL", "1") or 1))
    count = int(parts["COUNT"]) if parts.get("COUNT", "").isdigit() else None
    until = None
    if parts.get("UNTIL"):
        try:
            until = parse_value({}, parts["UNTIL"], local)
        except ValueError:
            until = None
    byday = []
    for item in filter(None, parts.get("BYDAY", "").split(",")):
        match = re.fullmatch(r"([+-]?\d{0,2})(MO|TU|WE|TH|FR|SA|SU)", item.upper())
        if match:
            byday.append((int(match.group(1) or 0), WEEKDAYS[match.group(2)]))
    bymonthday = [int(item) for item in parts.get("BYMONTHDAY", "").split(",") if re.fullmatch(r"-?\d{1,2}", item)]
    is_date = not isinstance(start, datetime)
    results = []
    seen = 0

    def past_until(moment):
        if until is None:
            return False
        if isinstance(until, datetime) and not is_date:
            return moment > until
        limit = until if not isinstance(until, datetime) else until.date()
        return (moment if is_date else moment.date()) > limit

    def accept(moment):
        nonlocal seen
        if past_until(moment):
            return False
        seen += 1
        if since is None or to_datetime(moment, local) >= since:
            results.append(moment)
        return count is None or seen < count

    def beyond(moment):
        return to_datetime(moment, local) > until_limit

    step = 0
    week_start = None
    if freq == "WEEKLY":
        week_start = start - timedelta(days=start.weekday())
        days = sorted({weekday for _, weekday in byday}) or [start.weekday()]
    if since is not None and freq in ("DAILY", "WEEKLY"):
        # Whole periods before the window cannot overlap it; `since` already includes the
        # event duration. Use the event's calendar days, not elapsed 24-hour spans across DST.
        viewing_day = since.astimezone(local if is_date else start.tzinfo).date()
        if freq == "DAILY":
            start_day = start if is_date else start.date()
            step = max(0, (viewing_day - start_day).days // interval)
            seen = step
        else:
            week_day = week_start if is_date else week_start.date()
            step = max(0, (viewing_day - week_day).days // (7 * interval))
            if step:
                seen = sum(day >= start.weekday() for day in days) + (step - 1) * len(days)
        if step and count is not None and seen >= count:
            return []
    if (since is not None and since.tzinfo is not None and count is None
            and freq in ("MONTHLY", "YEARLY") and (is_date or start.tzinfo is not None)):
        # Without COUNT, whole earlier calendar periods cannot affect the result.
        # Keep the first intersecting period, in the event's own timezone.
        viewing_day = since.astimezone(local if is_date else start.tzinfo).date()
        months = (viewing_day.year - start.year) * 12 + viewing_day.month - start.month
        period = interval * (12 if freq == "YEARLY" else 1)
        step = max(0, months // period)
    # Preserve the existing absolute monthly/yearly scan horizon.
    last_step = 50000 if freq in ("MONTHLY", "YEARLY") else step + 50000
    while len(results) < MAX_INSTANCES and step < last_step:
        if freq == "DAILY":
            moment = start + timedelta(days=step * interval)
            if beyond(moment) or not accept(moment):
                break
        elif freq == "WEEKLY":
            week = week_start + timedelta(weeks=step * interval)
            stop = False
            for weekday in days:
                moment = week + timedelta(days=weekday)
                if moment < start:
                    continue
                if beyond(moment) or not accept(moment):
                    stop = True
                    break
            if stop or beyond(week):
                break
        elif freq in ("MONTHLY", "YEARLY"):
            months = step * interval * (12 if freq == "YEARLY" else 1)
            anchor = add_months(start.replace(day=1), months)
            if anchor is None or beyond(anchor):
                break
            if freq == "YEARLY" and not byday and not bymonthday:
                candidates = [start.day] if anchor.month == start.month else []
            elif byday:
                candidates = nth_weekdays(anchor.year, anchor.month, byday)
            elif bymonthday:
                last = (add_months(anchor, 1) - timedelta(days=1)).day
                candidates = sorted({day if day > 0 else last + day + 1 for day in bymonthday if 1 <= (day if day > 0 else last + day + 1) <= last})
            else:
                candidates = [start.day]
            stop = False
            for day in candidates:
                try:
                    moment = anchor.replace(day=day)
                except ValueError:
                    continue
                if moment < start:
                    continue
                if beyond(moment) or not accept(moment):
                    stop = True
                    break
            if stop:
                break
        else:
            return [start]
        step += 1
    return results


def iso(value, local) -> str:
    if isinstance(value, datetime):
        return value.astimezone(local).isoformat(timespec="seconds")
    return value.isoformat()


LINK_FIELDS = ("URL", "CONFERENCE", "X-GOOGLE-CONFERENCE", "X-MICROSOFT-ONLINEMEETINGURL", "X-MICROSOFT-SKYPETEAMSMEETINGURL")
LINK_PATTERN = re.compile(r"https://[^\s<>\"'()\[\]]+", re.IGNORECASE)
MAX_LINKS = 5


def links_of(props) -> list[str]:
    """Https links an event carries: its URL and conference fields first, then those in DESCRIPTION.
    Which of them is a meeting is the bar's call (logic/meetings.mjs)."""
    found: list[str] = []
    # Only scan fields until enough distinct links were found. In particular,
    # do not allocate every regex match or unescape later descriptions eagerly.
    texts = chain(
        (value for key, _, value in props if key in LINK_FIELDS and value),
        (unescape(value) for key, _, value in props if key == "DESCRIPTION" and value),
    )
    for text in texts:
        for match in LINK_PATTERN.finditer(text):
            link = match.group().rstrip(".,;:!?")[:500]
            if link not in found:
                found.append(link)
            if len(found) >= MAX_LINKS:
                return found
    return found


class ComponentCache:
    """Bounded, in-memory lexical data for immutable local calendar sources.

    Date interpretation and occurrence expansion still run with the current
    local timezone for every requested window. The serial reader owns this cache.
    """
    def __init__(self, budget=8 * 1024 * 1024, limit=16):
        self.budget = budget
        self.limit = limit
        self.entries = OrderedDict()
        self.estimates = OrderedDict()
        self.bytes = 0
        self.access = 0

    def _evictions(self, size):
        if size > self.budget or self.limit <= 0:
            return None
        available = self.budget - self.bytes
        count = len(self.entries)
        remove = []
        for source, (_, _, charge, last) in self.entries.items():
            if size <= available and count < self.limit:
                break
            # The reader visits as many as sixteen sources on each refresh.
            # Do not displace a resident seen in that recent working set just
            # to admit the next source in a cyclic scan.
            if self.access - last <= self.limit:
                return None
            available += charge
            count -= 1
            remove.append(source)
        return remove if size <= available and count < self.limit else None

    def get(self, source, text):
        self.access += 1
        entry = self.entries.get(source)
        if entry is not None:
            old_text, parsed, size, _ = entry
            if old_text == text:
                self.entries[source] = (old_text, parsed, size, self.access)
                self.entries.move_to_end(source)
                return parsed
            self.bytes -= size
            del self.entries[source]
        parsed = components(unfold(text), "VEVENT")
        if self.limit <= 0 or self.budget <= 0:
            return parsed
        # A previous estimate may reject admission cheaply. It can never
        # authorize admission: charge the actual new tree before retaining it.
        fingerprint = (len(text), hash(text))
        estimate = self.estimates.get(source)
        if estimate is None or estimate[0] != fingerprint:
            # First sighting is only a bounded marker. Do not retain or charge
            # a lexical tree when someone opens a source for the first time.
            self.estimates[source] = (fingerprint, None)
            self.estimates.move_to_end(source)
            if len(self.estimates) > self.limit:
                self.estimates.popitem(last=False)
            return parsed
        self.estimates.move_to_end(source)
        if estimate[1] is not None and self._evictions(estimate[1]) is None:
            return parsed
        size = self._size((text, parsed))
        self.estimates[source] = (fingerprint, size)
        self.estimates.move_to_end(source)
        if len(self.estimates) > self.limit:
            self.estimates.popitem(last=False)
        remove = self._evictions(size)
        if remove is None:
            return parsed
        for key in remove:
            _, _, removed, _ = self.entries.pop(key)
            self.bytes -= removed
        self.entries[source] = (text, parsed, size, self.access)
        self.bytes += size
        return parsed

    def _size(self, value):
        # Account for the Python containers and strings retained by an entry.
        # This is a conservative per-entry heap estimate, not process RSS.
        # Parser trees are acyclic. Count shared references more than once
        # instead of allocating a large visited set while admitting a source.
        pending, size = [value], 0
        while pending:
            item = pending.pop()
            size += sys.getsizeof(item)
            if size > self.budget:
                break
            if isinstance(item, dict):
                pending.extend(item.keys())
                pending.extend(item.values())
            elif isinstance(item, (list, tuple)):
                pending.extend(item)
        return size

    def clear(self):
        self.entries.clear()
        self.estimates.clear()
        self.bytes = 0
        self.access = 0


def events_from_ics(text: str, start: datetime, end: datetime, local=None) -> list[dict]:
    return events_from_components(components(unfold(text), "VEVENT"), start, end, local)


def events_from_components(prepared, start: datetime, end: datetime, local=None) -> list[dict]:
    local = local or datetime.now().astimezone().tzinfo
    events, overrides = [], {}
    parsed = []
    for component in prepared:
        props = component["props"]
        try:
            params, value = first(props, "DTSTART")
            if value is None:
                continue
            begin = parse_value(params or {}, value, local)
            end_params, end_value = first(props, "DTEND")
            if end_value is not None:
                finish = parse_value(end_params or {}, end_value, local)
            else:
                _, duration = first(props, "DURATION")
                delta = parse_duration(duration) if duration else None
                finish = begin + (delta if delta is not None else (timedelta(days=1) if not isinstance(begin, datetime) else timedelta(0)))
            length = finish - begin
        except (ValueError, TypeError, OverflowError):
            continue  # a start and an end of different kinds, or a date nothing can hold
        _, status = first(props, "STATUS")
        _, uid = first(props, "UID")
        recurrence_params, recurrence = first(props, "RECURRENCE-ID")
        item = {
            "uid": uid or "", "begin": begin, "length": length,
            "props": props,  # presentation fields are read only for a visible occurrence
            "alarms": alarms_of(component), "rrule": first(props, "RRULE")[1],
            "cancelled": (status or "").upper() == "CANCELLED",
            "exdates": set(),
        }
        for key, ex_params, ex_value in props:
            if key == "EXDATE":
                for piece in ex_value.split(","):
                    try:
                        item["exdates"].add(iso(parse_value(ex_params, piece, local), local))
                    except ValueError:
                        pass
        if recurrence:
            try:
                overrides.setdefault(item["uid"], set()).add(iso(parse_value(recurrence_params or {}, recurrence, local), local))
            except ValueError:
                pass
            item["rrule"] = None
        parsed.append(item)

    for item in parsed:
        begin = item["begin"]
        try:
            starts = expand(begin, item["rrule"], end, local, start - abs(item["length"])) if item["rrule"] else [begin]
        except (ValueError, TypeError, OverflowError):
            starts = [begin]  # a rule that cannot be read leaves the event itself
        replaced = overrides.get(item["uid"], set()) if item["rrule"] else set()
        metadata = None
        for moment in starts:
            key = iso(moment, local)
            if key in item["exdates"] or key in replaced or item["cancelled"]:
                continue
            finish = moment + item["length"]
            all_day = not isinstance(moment, datetime)
            if to_datetime(finish, local) <= start or to_datetime(moment, local) >= end:
                continue
            if all_day and finish <= moment:
                finish = moment + timedelta(days=1)
            if metadata is None:
                props = item["props"]
                metadata = (unescape(first(props, "SUMMARY")[1] or "").strip()[:300] or "(untitled)",
                            unescape(first(props, "LOCATION")[1] or "").strip()[:300], links_of(props))
            title, location, links = metadata
            events.append({"uid": item["uid"], "title": title, "location": location,
                           "start": iso(moment, local), "end": iso(finish, local), "allDay": all_day,
                           "alarms": item["alarms"], "links": links})
            if len(events) >= MAX_INSTANCES:
                return events
    return events


