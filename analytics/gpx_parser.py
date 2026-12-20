from datetime import datetime, timezone
from xml.etree.ElementTree import ParseError

from defusedxml import ElementTree as SafeET
from defusedxml.common import DefusedXmlException

from models import GPSPoint

MAX_GPX_BYTES = 20 * 1024 * 1024


class GPXParseError(ValueError):
    """The file is not a usable GPX track."""


def _local_name(tag) -> str:
    # GPX files carry an XML namespace, so tags look like "{...}trkpt"
    if not isinstance(tag, str):
        return ""
    return tag.rsplit("}", 1)[-1]


def _child_text(element, name):
    for child in element:
        if _local_name(child.tag) == name:
            text = (child.text or "").strip()
            return text or None
    return None


def _parse_time(text: str, number: int) -> datetime:
    try:
        timestamp = datetime.fromisoformat(text)
    except ValueError as error:
        raise GPXParseError(
            f"track point {number}: invalid timestamp {text!r}"
        ) from error
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    return timestamp


def parse_gpx(content: str | bytes) -> list[GPSPoint]:
    if isinstance(content, str):
        content = content.encode("utf-8")
    if len(content) > MAX_GPX_BYTES:
        raise GPXParseError("file is too large")

    try:
        root = SafeET.fromstring(content)
    except ParseError as error:
        raise GPXParseError("file is not valid XML") from error
    except DefusedXmlException as error:
        raise GPXParseError("file contains forbidden XML constructs") from error

    if _local_name(root.tag) != "gpx":
        raise GPXParseError("file is not a GPX document")

    points: list[GPSPoint] = []
    for element in root.iter():
        if _local_name(element.tag) != "trkpt":
            continue
        number = len(points) + 1

        lat_text, lon_text = element.get("lat"), element.get("lon")
        if lat_text is None or lon_text is None:
            raise GPXParseError(
                f"track point {number}: missing latitude or longitude"
            )
        try:
            latitude, longitude = float(lat_text), float(lon_text)
        except ValueError as error:
            raise GPXParseError(
                f"track point {number}: latitude and longitude must be numbers"
            ) from error

        time_text = _child_text(element, "time")
        if time_text is None:
            raise GPXParseError(f"track point {number}: no timestamp")
        timestamp = _parse_time(time_text, number)

        elevation_text = _child_text(element, "ele")
        try:
            elevation = float(elevation_text) if elevation_text is not None else None
        except ValueError as error:
            raise GPXParseError(
                f"track point {number}: elevation must be a number"
            ) from error

        try:
            points.append(
                GPSPoint(
                    latitude=latitude,
                    longitude=longitude,
                    timestamp=timestamp,
                    elevation=elevation,
                )
            )
        except ValueError as error:
            raise GPXParseError(f"track point {number}: {error}") from error

    if not points:
        raise GPXParseError("no track points found")
    return points