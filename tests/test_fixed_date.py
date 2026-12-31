import re
import unittest
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pentad_calendar.ics import parse_value, zone


def reference(params, value, local):
    value = value.strip()
    if params.get("VALUE") == "DATE" or re.fullmatch(r"\d{8}", value):
        return datetime.strptime(value[:8], "%Y%m%d").date()
    match = re.fullmatch(r"(\d{8}T\d{6})(Z?)", value)
    if not match:
        raise ValueError(value)
    moment = datetime.strptime(match.group(1), "%Y%m%dT%H%M%S")
    if match.group(2):
        return moment.replace(tzinfo=timezone.utc)
    return moment.replace(tzinfo=zone(params.get("TZID"), local))


def outcome(fn, params, value, local):
    try:
        return fn(params, value, local)
    except ValueError:
        return "invalid"


class FixedDateTests(unittest.TestCase):
    def test_exact_width_and_unusual_input_match_previous_parser(self):
        local = ZoneInfo("Europe/Warsaw")
        values = ["00000101", "00010101", "20240229", "20230229", "20241301",
                  "20241232", "99991231", "2024011", "２０２４０１０１", "20240101 trailing",
                  "20240101T000000Z", "20240101T240000", "20240331T023000",
                  "20240101T120060Z", "20240101T120000", "٢٠٢٤٠١٠١T١٢٠٠٠٠Z"]
        for year in (1, 1900, 2000, 2024, 9999):
            for month in range(0, 14):
                for day in (0, 1, 28, 29, 30, 31, 32):
                    d=f"{year:04}{month:02}{day:02}"
                    values += [d, d+"T123456", d+"T123456Z"]
        for params in ({}, {"VALUE":"DATE"}, {"TZID":"America/New_York"}, {"TZID":"missing"}):
            for value in values:
                self.assertEqual(outcome(parse_value,params,value,local),outcome(reference,params,value,local),(params,value))
