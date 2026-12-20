from datetime import datetime, timezone

import pytest

import gpx_parser
from distance import haversine_distance
from gpx_parser import GPXParseError, parse_gpx
from metrics import summarize_run

NAMESPACE = 'xmlns="http://www.topografix.com/GPX/1/1"'


def trkpt(lat, lon, time="2026-12-19T07:00:00Z", ele=None):
    text = f'<trkpt lat="{lat}" lon="{lon}">'
    if ele is not None:
        text += f"<ele>{ele}</ele>"
    if time is not None:
        text += f"<time>{time}</time>"
    return text + "</trkpt>"


def gpx_file(*segments, namespace=True):
    ns = f" {NAMESPACE}" if namespace else ""
    body = "".join(f"<trkseg>{''.join(seg)}</trkseg>" for seg in segments)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<gpx version="1.1" creator="test"{ns}><trk>{body}</trk></gpx>'
    )


def test_parses_coordinates_and_time():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0), trkpt(28.001, 77.001, "2026-12-19T07:00:05Z")])

    #Act
    points = parse_gpx(content)

    #Assert
    assert len(points) == 2
    assert points[0].latitude == 28.0
    assert points[1].longitude == 77.001
    assert points[1].timestamp == datetime(2026, 12, 19, 7, 0, 5, tzinfo=timezone.utc)


def test_elevation_is_parsed_when_present_and_none_when_missing():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0, ele=215.5), trkpt(28.001, 77.0)])

    #Act
    points = parse_gpx(content)

    #Assert
    assert points[0].elevation == 215.5
    assert points[1].elevation is None


def test_multiple_segments_are_concatenated_in_order():
    #Arrange
    content = gpx_file(
        [trkpt(28.0, 77.0, "2026-12-19T07:00:00Z")],
        [trkpt(29.0, 78.0, "2026-12-19T07:10:00Z")],
    )

    #Act
    points = parse_gpx(content)

    #Assert
    assert [p.latitude for p in points] == [28.0, 29.0]


def test_file_without_namespace_is_accepted():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0)], namespace=False)

    #Act
    points = parse_gpx(content)

    #Assert
    assert len(points) == 1


def test_offset_timestamp_is_converted_to_utc():
    #Arrange: 12:30 at UTC+5:30 is 07:00 UTC
    content = gpx_file([trkpt(28.0, 77.0, "2026-12-19T12:30:00+05:30")])

    #Act
    points = parse_gpx(content)

    #Assert
    assert points[0].timestamp.hour == 7
    assert points[0].timestamp.minute == 0


def test_timestamp_without_zone_is_assumed_utc():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0, "2026-12-19T07:00:00")])

    #Act
    points = parse_gpx(content)

    #Assert
    assert points[0].timestamp == datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)


def test_missing_timestamp_is_rejected():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0, time=None)])

    #Act and Assert
    with pytest.raises(GPXParseError, match="timestamp"):
        parse_gpx(content)


def test_invalid_xml_is_rejected():
    with pytest.raises(GPXParseError, match="XML"):
        parse_gpx("<gpx><trk>")


def test_root_must_be_gpx():
    with pytest.raises(GPXParseError, match="GPX"):
        parse_gpx("<kml></kml>")


def test_file_without_track_points_is_rejected():
    #Arrange
    content = gpx_file([])

    #Act and Assert
    with pytest.raises(GPXParseError, match="no track points"):
        parse_gpx(content)


def test_out_of_range_latitude_is_rejected():
    #Arrange
    content = gpx_file([trkpt(95.0, 77.0)])

    #Act and Assert
    with pytest.raises(GPXParseError, match="latitude"):
        parse_gpx(content)


@pytest.mark.parametrize("bad_value", ["abc", "nan"])
def test_non_numeric_coordinate_is_rejected(bad_value):
    #Arrange
    content = gpx_file([trkpt(bad_value, 77.0)])

    #Act and Assert
    with pytest.raises(GPXParseError, match="latitude"):
        parse_gpx(content)


def test_bytes_input_is_accepted():
    #Arrange
    content = gpx_file([trkpt(28.0, 77.0)]).encode("utf-8")

    #Act
    points = parse_gpx(content)

    #Assert
    assert len(points) == 1


def test_oversized_file_is_rejected(monkeypatch):
    #Arrange: shrink the limit instead of building a 20 MB string
    monkeypatch.setattr(gpx_parser, "MAX_GPX_BYTES", 10)
    content = gpx_file([trkpt(28.0, 77.0)])

    #Act and Assert
    with pytest.raises(GPXParseError, match="too large"):
        parse_gpx(content)


def test_entity_declaration_is_rejected():
    #Arrange: entity tricks can blow up memory in naive XML parsers
    content = '<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY a "aaa">]><gpx>&a;</gpx>'

    #Act and Assert
    with pytest.raises(GPXParseError, match="XML"):
        parse_gpx(content)


def test_parsed_points_feed_the_metrics_engine():
    #Arrange
    content = gpx_file([
        trkpt(0.0, 0.0, "2026-12-19T07:00:00Z"),
        trkpt(0.0, 0.001, "2026-12-19T07:01:00Z"),
        trkpt(0.0, 0.002, "2026-12-19T07:02:00Z"),
    ])

    #Act
    summary = summarize_run(parse_gpx(content))

    #Assert
    assert summary.total_distance_m == pytest.approx(
        haversine_distance(0.0, 0.0, 0.0, 0.002)
    )
    assert summary.elapsed_s == 120