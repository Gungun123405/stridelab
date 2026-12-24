import json
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from models import GPSPoint

EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

# The phone stores Unix milliseconds. A value below this (2000-01-01) is almost
# certainly seconds by mistake, which would land the point in 1970.
MIN_PLAUSIBLE_MS = 946_684_800_000


@dataclass(frozen=True)
class SkippedLine:
    line_number: int
    reason: str


@dataclass(frozen=True)
class ImportResult:
    points: list[GPSPoint]
    skipped: list[SkippedLine]


def _required_number(record: dict, key: str):
    if key not in record:
        raise ValueError(f"missing field {key!r}")
    value = record[key]
    # bool is a subclass of int in Python, so exclude it explicitly
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{key!r} must be a number")
    return value


def _number_or_none(value):
    """A phone value that is absent, not a number, or not finite becomes None."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value):
        return None
    return float(value)


def _to_utc(milliseconds) -> datetime:
    if not math.isfinite(milliseconds):
        raise ValueError("timestamp must be a finite number")
    if milliseconds < MIN_PLAUSIBLE_MS:
        raise ValueError(
            f"timestamp {milliseconds} is too small to be Unix milliseconds"
        )
    try:
        return EPOCH + timedelta(milliseconds=milliseconds)
    except OverflowError as error:
        raise ValueError("timestamp is out of range") from error


def _convert(record: dict) -> GPSPoint:
    timestamp = _to_utc(_required_number(record, "t"))
    latitude = _required_number(record, "lat")
    longitude = _required_number(record, "lon")

    speed = _number_or_none(record.get("speed"))
    if speed is not None and speed < 0:
        speed = None  # a negative speed cannot be real, so treat it as unknown

    # GPSPoint does its own validation (ranges, finite values, negative accuracy)
    return GPSPoint(
        latitude=latitude,
        longitude=longitude,
        timestamp=timestamp,
        accuracy=_number_or_none(record.get("acc")),
        speed=speed,
    )


def import_phone_points(text: str) -> ImportResult:
    """Read the phone's one-JSON-object-per-line file.

    Bad lines are skipped and reported, never allowed to crash the import.
    Points come back sorted by time.
    """
    points: list[GPSPoint] = []
    skipped: list[SkippedLine] = []

    for number, line in enumerate(text.splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        try:
            record = json.loads(line)
            if not isinstance(record, dict):
                raise ValueError("line is not a JSON object")
            points.append(_convert(record))
        except json.JSONDecodeError:
            skipped.append(SkippedLine(number, "not valid JSON"))
        except ValueError as error:
            skipped.append(SkippedLine(number, str(error)))

    points.sort(key=lambda point: point.timestamp)  # stable, so ties keep file order
    return ImportResult(points=points, skipped=skipped)


def import_phone_file(path) -> ImportResult:
    return import_phone_points(
        Path(path).read_text(encoding="utf-8", errors="replace")
    )